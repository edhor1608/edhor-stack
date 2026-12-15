#!/bin/bash
# Personal lint rules as a cross-harness hook for Claude Code, Codex, Cursor, and Antigravity.
# Runs at three points, not on every single edit:
#   Stop                 agent finished a run: checks session changes, blocks once per finding state
#   git commit           before a commit: checks working tree changes, blocks once per finding state
#   lint / typecheck     after an agent lint or typecheck call: adds session findings as context
#
# Session-Änderungen sind Working-Tree-Dateien mit mtime seit Session-Start plus eigene
# Commits seit der Baseline HEAD@{start}. Der Start kommt vom Prompt-Hook
# (record-session-start.sh), sonst von der Geburtszeit des Transkripts.
#
# Stop und Commit blocken pro Session nur, wenn sich der Befund-Stand geändert hat:
# was der Agent bewusst stehen lässt, blockt nicht erneut.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
payload=$(cat)
field() { printf '%s' "$payload" | jq -r "$1"; }

script_dir=$(cd "$(dirname "$0")" && pwd)
state_dir=${XDG_STATE_HOME:-$HOME/.local/state}/personal-lint
# Antigravity schreibt dieselben Felder in camelCase
event=$(field '.hook_event_name // .hookEventName // empty')
session_id=$(field '.conversation_id // .session_id // .conversationId // empty')
cwd=$(field '.cwd // empty')
workspace_roots=$(field '(.workspace_roots // .workspacePaths)[]?')
transcript_path=$(field '.transcript_path // .transcriptPath // empty')
antigravity=$(field 'has("hookEventName")')
[ -n "$cwd" ] || cwd=${CURSOR_PROJECT_DIR:-}
[ -n "$cwd" ] || cwd=$(printf '%s\n' "$workspace_roots" | head -1)

file_birth_epoch() {
  local t
  # GNU zuerst: GNU stat -f ist der Dateisystem-Modus und "gelingt" mit Müll
  t=$(stat -c %W "$1" 2>/dev/null) || t=$(stat -f %B "$1" 2>/dev/null)
  case "$t" in ''|0|-) return 1 ;; esac
  printf '%s' "$t"
}
mtime_epoch() { stat -c %Y "$1" 2>/dev/null || stat -f %m "$1"; }
iso_utc() { date -u -r "$1" +%FT%TZ 2>/dev/null || date -u -d "@$1" +%FT%TZ; }

session_start=""
[ -n "$session_id" ] && [ -f "$state_dir/$session_id.start" ] && session_start=$(cat "$state_dir/$session_id.start")
[ -z "$session_start" ] && [ -f "$transcript_path" ] && session_start=$(file_birth_epoch "$transcript_path")

repo_root_of() {
  local path=$1
  [ -d "$path" ] || path=$(dirname "$path")
  git -C "$path" rev-parse --show-toplevel 2>/dev/null || true
}

# HEAD zum Session-Start laut Reflog; leer, wenn seither nichts committet wurde
session_base() {
  [ -n "$session_start" ] || return
  local base
  base=$(git rev-parse --verify --quiet "HEAD@{$(iso_utc "$session_start")}" 2>/dev/null) || return
  [ "$base" != "$(git rev-parse HEAD)" ] && printf '%s' "$base"
}

# Commits, die seit $1 in diesem Checkout entstanden und noch in HEAD sind. Reflog statt
# Autor: per Pull geholte Commits tragen oft dieselbe E-Mail, sind aber nicht Session-Arbeit.
own_commits() {
  git log -g --date=unix --format='%H %gd %gs' HEAD 2>/dev/null \
    | sed -nE 's/^([0-9a-f]+) HEAD@\{([0-9]+)\} (commit( \([a-z]+\))?|.*\((pick|reword|edit|squash|fixup)\)|cherry-pick|revert): .*/\2 \1/p' \
    | while read -r time sha; do
      [ "$time" -ge "$1" ] && git merge-base --is-ancestor "$sha" HEAD 2>/dev/null && printf '%s\n' "$sha"
    done | sort -u
}

# Im aktuellen Repo: geänderte Working-Tree-Dateien (mit $1=since nur die seit dem
# Session-Start angefassten) plus eigene Commits seit dem Session-Start, auf Lint-Sprachen gefiltert.
changed_files() {
  local since=$1 base=$2 sha
  {
    # vor dem ersten Commit gibt es kein HEAD: dann zählen die gestagten Dateien
    { git diff --name-only HEAD 2>/dev/null || git diff --name-only --cached; git ls-files --others --exclude-standard; } \
      | while IFS= read -r f; do
        [ -f "$f" ] || continue
        [ -z "$since" ] || [ "$(mtime_epoch "$f")" -ge "$since" ] && printf '%s\n' "$f"
      done
    if [ -n "$base" ]; then
      own_commits "$since" | while read -r sha; do git diff-tree --no-commit-id --name-only -r "$sha"; done
    fi
  } | grep -E '\.(js|jsx|ts|tsx|mjs|cjs|mts|cts|kt|kts|swift|sql)$' \
    | sort -u | while IFS= read -r f; do [ -f "$f" ] && printf '%s/%s\n' "$PWD" "$f"; done | head -100
}

# lint_repos <scope> < repo-roots: Befunde aller Repos; scope=session oder worktree
lint_repos() {
  local scope=$1 repo_root base files
  while IFS= read -r repo_root; do
    [ -n "$repo_root" ] || continue
    # Per-repo opt-out, e.g. repositories containing generated upstream code (pstack, emil)
    [ -e "$repo_root/.personal-lint-ignore" ] && continue
    (
      cd "$repo_root" || exit
      # Pfade mit Umlauten unquotiert, sonst scheitert der Datei-Check
      export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.quotePath GIT_CONFIG_VALUE_0=false
      base=""
      if [ "$scope" = session ]; then
        base=$(session_base)
        files=$(changed_files "$session_start" "$base")
      else
        files=$(changed_files "" "")
      fi
      [ -n "$files" ] || exit
      lint_runner="${PERSONAL_LINT_RUNNER:-$script_dir/lint-files.sh}"
      printf '%s\n' "$files" | tr '\n' '\0' \
        | PERSONAL_LINT_BASE=${base:-HEAD} xargs -0 "$lint_runner"
    ) </dev/null
  done
}

# new_findings <mode> <out>: true, wenn dieser Befund-Stand in der Session noch nicht gemeldet wurde
new_findings() {
  local findings_file="$state_dir/${session_id:-no-session}.$1.findings" digest
  if [ -z "$2" ]; then
    rm -f "$findings_file"
    return 1
  fi
  [ -n "$session_id" ] || return 0
  # Ohne Zeilen/Spalten und sortiert: Verschiebungen und die wechselnde Ausgabe-Reihenfolge
  # des Linters ergeben keinen "neuen" Befund-Stand
  digest=$(printf '%s\n' "$2" | sed -E 's/:[0-9]+(:[0-9]+)?[: ]/:/' | sort | cksum | cut -d' ' -f1)
  [ "$(cat "$findings_file" 2>/dev/null)" = "$digest" ] && return 1
  mkdir -p "$state_dir" && printf '%s' "$digest" > "$findings_file"
}

intent_roots() {
  printf '%s' "$payload" | python3 "$script_dir/bash-intent.py" 2>/dev/null \
    | awk -F'\t' -v kind="$1" '$1 == kind { print $2 }' \
    | while IFS= read -r dir; do repo_root_of "$dir"; done | sort -u
}

on_stop() {
  # Re-Entry-Guard: Stop wurde schon von einem Stop-Hook ausgelöst. Antigravity 1.5.27 lässt
  # continuationActive dabei auf false und zählt nur executionNum hoch.
  [ "$(field '.stop_hook_active == true or .continuationActive == true or (.executionNum // 0) > 0')" = "true" ] && return
  # Antigravity: nur ein reguläres Turn-Ende lintet, kein Abbruch, Fehler oder Limit
  case "$(field '.terminationReason // "NO_TOOL_CALL"')" in NO_TOOL_CALL|TERMINAL_STEP_TYPE) ;; *) return ;; esac
  [ -n "$cwd" ] || return
  local roots out reason
  roots=$({
    printf '%s\n' "$cwd" "$workspace_roots"
    # Claude legt Subagent-Transkripte neben das Haupttranskript
    for transcript in "$transcript_path" "${transcript_path%.jsonl}"/subagents/*.jsonl; do
      [ -f "$transcript" ] && python3 "$script_dir/session-paths.py" "$transcript" "$cwd" 2>/dev/null
    done
  } | sort -u | while IFS= read -r path; do [ -n "$path" ] && repo_root_of "$path"; done | sort -u)
  [ -n "$roots" ] || return
  out=$(printf '%s\n' "$roots" | lint_repos session)
  new_findings stop "$out" || return
  reason="Personal lint rules (local quality checks, not part of the repo config) flagged these issues in files changed during this session:

$out
Fix the issues in the files you changed where appropriate, then stop. Do NOT run repo-wide lint fixes because of this."
  # Codex und Antigravity lehnen unbekannte Felder in der Stop-Ausgabe ab, daher je Harness nur das eigene Format
  if [ "$event" = stop ]; then
    jq -n --arg r "$reason" '{followup_message: $r}'
  elif [ "$antigravity" = true ]; then
    jq -n --arg r "$reason" '{decision: "continue", reason: $r}'
  else
    jq -n --arg r "$reason" '{decision: "block", reason: $r}'
  fi
}

on_commit() {
  local roots out reason
  roots=$(intent_roots commit)
  [ -n "$roots" ] || return
  out=$(printf '%s\n' "$roots" | lint_repos worktree)
  new_findings commit "$out" || return
  reason="Commit blocked: personal lint rules (local quality checks, not part of the repo config) flagged these issues in the working tree:

$out
Fix the issues in the files you changed where appropriate, then commit again. If you intentionally leave a finding in place, the same commit will pass on the next attempt. Do NOT run repo-wide lint fixes because of this."
  if [ "$event" = beforeShellExecution ]; then
    jq -n --arg r "$reason" '{permission: "deny", user_message: "Personal lint blocked the commit.", agent_message: $r}'
  else
    jq -n --arg r "$reason" '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: $r}}'
  fi
}

on_lint_call() {
  local roots out
  roots=$(intent_roots lint)
  [ -n "$roots" ] || return
  out=$(printf '%s\n' "$roots" | lint_repos session)
  [ -n "$out" ] || return
  jq -n --arg event "$event" --arg r "Alongside this lint run, personal lint rules (local quality checks, not part of the repo config) flagged these issues in files changed during this session:

$out
Address them alongside the other findings where appropriate. Do NOT run repo-wide lint fixes because of this." \
    '{hookSpecificOutput: {hookEventName: $event, additionalContext: $r}}'
}

command=$(field '.tool_input.command // .command // empty')
case "$event" in
  Stop|stop) on_stop ;;
  PreToolUse|beforeShellExecution) [[ "$command" == *commit* ]] && on_commit ;;
  PostToolUse|PostToolUseFailure)
    [[ "$command" =~ lint|tsc|tsgo|typecheck|type-check|check|biome|mypy|pyright|clippy|detekt|ruff ]] && on_lint_call
    ;;
esac
exit 0
