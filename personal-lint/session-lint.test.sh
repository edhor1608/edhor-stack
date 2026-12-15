#!/bin/bash
set -euo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)
test_root=$(mktemp -d)
trap 'rm -rf "$test_root"' EXIT

home_dir="$test_root/home"
export XDG_STATE_HOME="$test_root/state"
mkdir -p "$home_dir/.agents/personal-lint" "$home_dir/.agents/hooks" "$XDG_STATE_HOME/personal-lint"
cp "$script_dir/../hooks/shared/argv.py" "$home_dir/.agents/hooks/"
# Fake-Linter: gibt Baseline und Dateien aus, in zufälliger Reihenfolge wie der echte
cat > "$home_dir/.agents/personal-lint/lint-files.sh" <<'SH'
#!/bin/bash
{ printf 'base=%s\n' "${PERSONAL_LINT_BASE:-}"; printf '%s\n' "$@"; } \
  | awk -v seed="$RANDOM" 'BEGIN { srand(seed) } { print rand() "\t" $0 }' | sort | cut -f2-
SH
chmod +x "$home_dir/.agents/personal-lint/lint-files.sh"

init_repo() {
  local repo="$1" file="$2"
  mkdir -p "$repo"
  git -C "$repo" init -q
  git -C "$repo" config user.email test@example.com
  git -C "$repo" config user.name Test
  printf 'export const clean = true;\n' > "$repo/$file"
  git -C "$repo" add "$file"
  # Reflog-Eintrag klar vor dem Session-Start datieren
  GIT_COMMITTER_DATE=2020-01-01T00:00:00Z git -C "$repo" commit -qm init
}

epoch() { date -u -j -f %Y-%m-%dT%H:%M:%SZ "$1" +%s 2>/dev/null || date -u -d "$1" +%s; }
start_session() { epoch "$2" > "$XDG_STATE_HOME/personal-lint/$1.start"; }
run_hook() { HOME="$home_dir" PERSONAL_LINT_RUNNER="$home_dir/.agents/personal-lint/lint-files.sh" "$script_dir/session-lint.sh"; }
toplevel() { git -C "$1" rev-parse --show-toplevel; }

# --- Stop: dirty Working Trees aus cwd und Codex-Transkript-Pfaden ---------------
repo_one="$test_root/repo-one"
repo_two="$test_root/repo-two"
init_repo "$repo_one" one.ts
init_repo "$repo_two" two.tsx

transcript="$test_root/codex.jsonl"
jq -nc --arg input "const result = await tools.exec_command({\"cmd\":\"true\",\"workdir\":\"$repo_one\"});" \
  '{type:"response_item",payload:{type:"custom_tool_call",name:"exec",input:$input}}' > "$transcript"
jq -nc --arg path "$repo_two/two.tsx" \
  '{type:"response_item",payload:{type:"custom_tool_call",name:"exec",input:("const patch = \"*** Begin Patch\n*** Update File: " + $path + "\n*** End Patch\";")}}' >> "$transcript"
printf 'export const changed = true;\n' >> "$repo_one/one.ts"
printf 'export const changed = true;\n' >> "$repo_two/two.tsx"

result=$(jq -nc --arg cwd "$home_dir" --arg transcript_path "$transcript" \
  '{hook_event_name:"Stop",cwd:$cwd,transcript_path:$transcript_path}' | run_hook)
[ "$(printf '%s' "$result" | jq -r '.decision')" = "block" ]
reason=$(printf '%s' "$result" | jq -r '.reason')
[ "$(printf '%s' "$result" | jq 'has("followup_message")')" = false ] # Codex lehnt fremde Felder ab
printf '%s' "$reason" | grep -Fq "$(toplevel "$repo_one")/one.ts"
printf '%s' "$reason" | grep -Fq "$(toplevel "$repo_two")/two.tsx"
printf '%s' "$reason" | grep -Fq "base=HEAD" # nichts committet → Working-Tree-Baseline
printf 'stop: codex multi-repo passed\n'

# --- Stop: Claude-Transkript, Edit in einem anderen Repo; alte Dirty-Dateien zählen nicht
repo_claude="$test_root/repo-claude"
init_repo "$repo_claude" edited.ts
printf 'export const old = true;\n' > "$repo_claude/stale.ts"
touch -d 2020-06-01T00:00:00Z "$repo_claude/stale.ts" 2>/dev/null || touch -t 202006010000 "$repo_claude/stale.ts"
start_session claude-session 2021-01-01T00:00:00Z
printf 'export const edited = true;\n' >> "$repo_claude/edited.ts"
claude_transcript="$test_root/claude.jsonl"
tool_use() { jq -nc --arg name "$1" --arg path "$2" '{type:"assistant",cwd:"/",message:{content:[{type:"tool_use",name:$name,input:{file_path:$path}}]}}'; }
tool_use Edit "$repo_claude/edited.ts" > "$claude_transcript"
# nur gelesen: fremde Änderungen dort gehören nicht zur Session
repo_read="$test_root/repo-read"
init_repo "$repo_read" foreign.ts
printf 'export const foreign = true;\n' >> "$repo_read/foreign.ts"
tool_use Read "$repo_read/foreign.ts" >> "$claude_transcript"
# Subagent-Transkripte liegen neben dem Haupttranskript
repo_sub="$test_root/repo-sub"
init_repo "$repo_sub" sub.ts
printf 'export const sub = true;\n' >> "$repo_sub/sub.ts"
mkdir -p "$test_root/claude/subagents"
tool_use Write "$repo_sub/sub.ts" > "$test_root/claude/subagents/agent-1.jsonl"

result=$(jq -nc --arg cwd "$home_dir" --arg transcript_path "$claude_transcript" \
  '{hook_event_name:"Stop",session_id:"claude-session",cwd:$cwd,transcript_path:$transcript_path}' | run_hook)
reason=$(printf '%s' "$result" | jq -r '.reason')
printf '%s' "$reason" | grep -Fq "$(toplevel "$repo_claude")/edited.ts"
printf '%s' "$reason" | grep -Fq "$(toplevel "$repo_sub")/sub.ts"
if printf '%s' "$reason" | grep -Fq "foreign.ts"; then exit 1; fi
if printf '%s' "$reason" | grep -Fq "stale.ts"; then exit 1; fi # vor dem Session-Start geändert
[ -z "$(jq -nc --arg cwd "$repo_claude" '{hook_event_name:"Stop",stop_hook_active:true,session_id:"reentry",cwd:$cwd}' | run_hook)" ]
printf 'stop: claude transcript and stale files passed\n'

# --- Stop: committete Änderungen seit dem aufgezeichneten Session-Start -----------
repo_three="$test_root/repo-three"
init_repo "$repo_three" three.ts
base_sha=$(git -C "$repo_three" rev-parse HEAD)
start_session conv-committed 2021-01-01T00:00:00Z
printf 'export const committed = true;\n' >> "$repo_three/three.ts"
git -C "$repo_three" commit -qam 'session work'
[ -z "$(git -C "$repo_three" status --porcelain)" ]

# per Pull geholte Commits mit derselben Autor-E-Mail sind keine Session-Arbeit
upstream="$test_root/upstream"
git clone -q "$repo_three" "$upstream"
git -C "$upstream" config user.email test@example.com
git -C "$upstream" config user.name Test
printf 'export const pulled = true;\n' > "$upstream/pulled.ts"
git -C "$upstream" add pulled.ts && git -C "$upstream" commit -qm 'from elsewhere'
git -C "$repo_three" pull -q --no-rebase "$upstream" HEAD 2>/dev/null || git -C "$repo_three" pull -q --no-rebase --no-edit "$upstream" HEAD

# verworfene Session-Commits (reset) zählen nicht
printf 'export const discarded = true;\n' > "$repo_three/discarded.ts"
git -C "$repo_three" add discarded.ts && git -C "$repo_three" commit -qm 'discarded'
git -C "$repo_three" reset -q --hard HEAD~1
printf 'export const discarded = true;\n' > "$repo_three/discarded.ts"
touch -d 2020-06-01T00:00:00Z "$repo_three/discarded.ts" 2>/dev/null || touch -t 202006010000 "$repo_three/discarded.ts"
printf 'discarded.ts\n' >> "$repo_three/.git/info/exclude"

payload_three=$(jq -nc --arg root "$repo_three" \
  '{hook_event_name:"stop",conversation_id:"conv-committed",workspace_roots:[$root],status:"completed",loop_count:0}')
reason=$(printf '%s' "$payload_three" | run_hook | jq -r '.followup_message')
printf '%s' "$reason" | grep -Fq "$(toplevel "$repo_three")/three.ts"
printf '%s' "$reason" | grep -Fq "base=$base_sha" # Baseline = HEAD zum Session-Start
if printf '%s' "$reason" | grep -Eq "pulled.ts|discarded.ts"; then exit 1; fi
printf 'stop: committed changes passed\n'

# --- Stop: unveränderter Befund-Stand wird nicht erneut gemeldet ------------------
[ -z "$(printf '%s' "$payload_three" | run_hook)" ]
printf 'export const more = true;\n' > "$repo_three/four.ts"
result=$(printf '%s' "$payload_three" | run_hook)
[ "$(printf '%s' "$result" | jq 'keys')" = "$(jq -n '["followup_message"]')" ] # Cursor-Format
printf '%s' "$result" | jq -r '.followup_message' | grep -Fq "/four.ts"
printf 'stop: repeated findings passed\n'

# --- Antigravity: SessionStart merkt den Start, Stop liest Schreibpfade aus dem Transkript
repo_agy="$test_root/repo-agy"
init_repo "$repo_agy" agy.ts
printf 'export const old = true;\n' > "$repo_agy/stale.ts"
touch -d 2020-06-01T00:00:00Z "$repo_agy/stale.ts" 2>/dev/null || touch -t 202006010000 "$repo_agy/stale.ts"
repo_agy_run="$test_root/repo-agy-run"
init_repo "$repo_agy_run" run.ts
agy_session_start=$(jq -nc '{hookEventName:"SessionStart",conversationId:"agy-session",cwd:"/",workspacePaths:["/"]}' \
  | HOME="$home_dir" "$script_dir/record-session-start.sh")
[ "$agy_session_start" = "{}" ] # strenges protojson: unbekannte Felder machen die Ausgabe ungültig
[ -f "$XDG_STATE_HOME/personal-lint/agy-session.start" ]
printf 'export const agy = true;\n' >> "$repo_agy/agy.ts"
printf 'export const run = true;\n' >> "$repo_agy_run/run.ts"
agy_transcript="$test_root/agy/transcript_full.jsonl"
mkdir -p "$test_root/agy"
agy_call() { jq -nc --arg name "$1" --argjson args "$2" '{step_index:1,type:"PLANNER_RESPONSE",tool_calls:[{name:$name,args:$args}]}'; }
{
  agy_call write_file "$(jq -nc --arg p "$repo_agy/agy.ts" '{Path:$p,Content:"x",Overwrite:true}')"
  agy_call run_command "$(jq -nc --arg c "cd $repo_agy_run && echo hi" '{CommandLine:$c,WaitMsBeforeAsync:5000}')"
  agy_call read_file "$(jq -nc --arg p "$repo_read/foreign.ts" '{Path:$p}')"
} > "$agy_transcript"
agy_stop() {
  jq -nc --arg transcript "$agy_transcript" --argjson active "$1" --argjson execution "$2" --arg reason "${3:-NO_TOOL_CALL}" \
    '{hookEventName:"Stop",conversationId:"agy-session",cwd:"/",workspacePaths:["/"],transcriptPath:$transcript,
      continuationActive:$active,executionNum:$execution,fullyIdle:true,terminationReason:$reason,error:""}' | run_hook
}
# Re-Entry: der Stop-Hook hat diesen Turn schon verlängert. Antigravity 1.5.27 meldet dann
# continuationActive weiter false und zählt nur executionNum hoch.
[ -z "$(agy_stop true 1)" ]
[ -z "$(agy_stop false 1)" ]
# Abbruch, Fehler oder Limit: kein Weiterlaufen erzwingen und den Befund-Stand nicht als gemeldet merken
for reason in USER_CANCELED ERROR MAX_INVOCATIONS; do [ -z "$(agy_stop false 0 "$reason")" ]; done
result=$(agy_stop false 0)
[ "$(printf '%s' "$result" | jq -c 'keys')" = '["decision","reason"]' ]
[ "$(printf '%s' "$result" | jq -r '.decision')" = "continue" ]
reason=$(printf '%s' "$result" | jq -r '.reason')
printf '%s' "$reason" | grep -Fq "$(toplevel "$repo_agy")/agy.ts"
printf '%s' "$reason" | grep -Fq "$(toplevel "$repo_agy_run")/run.ts"
if printf '%s' "$reason" | grep -Eq "foreign.ts|stale.ts"; then exit 1; fi
# transcript.jsonl (kompakt) kodiert String-Argumente als JSON-String
agy_compact="$test_root/agy/transcript.jsonl"
agy_call write_file "$(jq -nc --arg p "$repo_agy/agy.ts" '{Path:($p|tojson),Content:("x"|tojson)}')" > "$agy_compact"
agy_call run_command "$(jq -nc --arg c "cd $repo_agy_run && echo hi" '{CommandLine:($c|tojson)}')" >> "$agy_compact"
compact_paths=$(python3 "$script_dir/session-paths.py" "$agy_compact" /nowhere)
printf '%s\n' "$compact_paths" | grep -Fxq "$repo_agy"
printf '%s\n' "$compact_paths" | grep -Fxq "$repo_agy_run"
printf 'stop: antigravity passed\n'

# --- git commit: blockt einmal pro Befund-Stand, Cursor bekommt sein Format -------
commit_payload() {
  jq -nc --arg event "$1" --arg cwd "$test_root" --arg command "$2" \
    '{hook_event_name:$event,session_id:"commit-session",conversation_id:"commit-session",cwd:$cwd,tool_input:{command:$command},command:$command}'
}
result=$(commit_payload PreToolUse "cd repo-one && git add -A && git commit -m wip" | run_hook)
[ "$(printf '%s' "$result" | jq -r '.hookSpecificOutput.permissionDecision')" = "deny" ]
printf '%s' "$result" | jq -r '.hookSpecificOutput.permissionDecisionReason' | grep -Fq "$(toplevel "$repo_one")/one.ts"
[ -z "$(commit_payload PreToolUse "git -C repo-one commit -m wip" | run_hook)" ] # bewusst stehen gelassen
[ -z "$(commit_payload PreToolUse "git -C repo-one status && echo commit" | run_hook)" ]
result=$(commit_payload PreToolUse "bash -lc 'cd repo-two && git commit -m wip'" | run_hook)
printf '%s' "$result" | jq -r '.hookSpecificOutput.permissionDecisionReason' | grep -Fq "/two.tsx"
printf 'export const again = true;\n' > "$repo_two/extra.ts" # neuer Befund-Stand
result=$(commit_payload beforeShellExecution "git -C repo-two commit -m wip" | run_hook)
[ "$(printf '%s' "$result" | jq -r '.permission')" = "deny" ]
printf '%s' "$result" | jq -r '.agent_message' | grep -Fq "/two.tsx"
# Codex: Command läuft im workdir, nicht im Session-cwd
result=$(jq -nc --arg cwd "$test_root" '{hook_event_name:"PreToolUse",session_id:"workdir-session",cwd:$cwd,tool_input:{command:"git commit -m wip",workdir:"repo-one"}}' | run_hook)
printf '%s' "$result" | jq -r '.hookSpecificOutput.permissionDecisionReason' | grep -Fq "/one.ts"
# erster Commit: kein HEAD, nur gestagte Dateien
repo_new="$test_root/repo-new"
mkdir -p "$repo_new" && git -C "$repo_new" init -q
printf 'export const first = true;\n' > "$repo_new/first.ts"
git -C "$repo_new" add first.ts
result=$(jq -nc --arg cwd "$repo_new" '{hook_event_name:"PreToolUse",session_id:"first-session",cwd:$cwd,tool_input:{command:"git commit -m init"}}' | run_hook)
printf '%s' "$result" | jq -r '.hookSpecificOutput.permissionDecisionReason' | grep -Fq "/first.ts"
printf 'commit gate passed\n'

# --- Lint/Typecheck: Zusatzkontext nach jedem Aufruf, auch bei Exit != 0 ----------
lint_payload() {
  jq -nc --arg event "$1" --arg cwd "$repo_claude" --arg command "$2" \
    '{hook_event_name:$event,session_id:"claude-session",cwd:$cwd,tool_input:{command:$command}}'
}
for command in "pnpm lint" "pnpm run typecheck" "npx tsc --noEmit" "FOO=1 ./node_modules/.bin/oxlint ." "pnpm nx run web:lint" \
  "./scripts/lint.sh" "cd . && golangci-lint run" "cargo clippy" "swiftlint" "./gradlew ktlintCheck" "bun run lint:fix" \
  "pnpm check" "make check" "bash -lc 'pnpm --filter web lint'"; do
  result=$(lint_payload PostToolUseFailure "$command" | run_hook)
  [ "$(printf '%s' "$result" | jq -r '.hookSpecificOutput.hookEventName')" = "PostToolUseFailure" ]
  printf '%s' "$result" | jq -r '.hookSpecificOutput.additionalContext' | grep -Fq "/edited.ts"
done
[ "$(lint_payload PostToolUse "pnpm lint" | run_hook | jq -r '.hookSpecificOutput.hookEventName')" = "PostToolUse" ]
for command in "pnpm test" "grep -rn lint src" "cat eslint.config.js" "node tsconfig.json" "git commit -m 'fix lint'" "echo linting" \
  "pnpm add -D eslint" "npm view eslint version" "pnpm why tsc" "brew install golangci-lint" "pnpm test -- --grep lint" \
  "pnpm --filter eslint-config build"; do
  [ -z "$(lint_payload PostToolUse "$command" | run_hook)" ]
done
printf 'lint call passed\n'
