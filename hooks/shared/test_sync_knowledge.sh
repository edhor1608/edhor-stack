#!/bin/bash
# Runs sync-knowledge.sh against scratch bare repos with HOME pointing at two simulated machines.
set -uo pipefail

script_dir=$(cd "$(dirname "$0")" && pwd)
script="$script_dir/sync-knowledge.sh"
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
export GIT_CONFIG_NOSYSTEM=1
export GIT_AUTHOR_DATE=2026-11-09T12:00:00Z GIT_COMMITTER_DATE=2026-11-09T12:00:00Z
fake_token="ghp_$(printf 'a%.0s' {1..30})"

failures=0
check() {
  if [ "$2" = "$3" ]; then
    printf 'ok   %s\n' "$1"
  else
    printf 'FAIL %s: expected [%s], got [%s]\n' "$1" "$3" "$2"
    failures=$((failures + 1))
  fi
}
has() { if grep -qF -- "$2" "$1" 2>/dev/null; then echo yes; else echo no; fi; }
head_of() { git -C "$1" rev-parse "${2:-main}"; }
log_lines() { [ -f "$1/memories/sync-blocked.log" ] && wc -l <"$1/memories/sync-blocked.log" | tr -d ' ' || echo 0; }

new_world() {
  world="$root/$1"
  mkdir -p "$world/seed"
  for repo in memories docs; do
    git init -q --bare -b main "$world/$repo.git"
    git clone -q "$world/$repo.git" "$world/seed/$repo" 2>/dev/null
    git -C "$world/seed/$repo" -c init.defaultBranch=main checkout -q -B main
  done
  mkdir -p "$world/seed/memories/memory/proj" "$world/seed/memories/findings"
  printf 'friction.jsonl merge=union\nmemory/*/MEMORY.md merge=union\n' >"$world/seed/memories/.gitattributes"
  printf 'sync-blocked.log\n' >"$world/seed/memories/.gitignore"
  printf -- '- [note](note.md)\n' >"$world/seed/memories/memory/proj/MEMORY.md"
  printf 'original line\n' >"$world/seed/memories/memory/proj/note.md"
  printf '{"tag":"seed"}\n' >"$world/seed/memories/friction.jsonl"
  printf 'docs seed\n' >"$world/seed/docs/index.md"
  printf 'node_modules/\n.env*\n' >"$world/seed/docs/.gitignore"
  for repo in memories docs; do
    git -C "$world/seed/$repo" -c user.email=s@t -c user.name=seed add -A
    git -C "$world/seed/$repo" -c user.email=s@t -c user.name=seed commit -q -m seed
    git -C "$world/seed/$repo" push -q origin main
  done
  for machine in a b; do
    local home="$world/$machine"
    mkdir -p "$home"
    HOME="$home" git config --global user.email "$machine@test"
    HOME="$home" git config --global user.name "$machine"
    for repo in memories docs; do
      git clone -q "$world/$repo.git" "$home/$repo"
    done
  done
  a="$world/a"
  b="$world/b"
}
sync() { HOME="$1" "$script" "${@:2}"; }

test_normal_sync() {
  new_world normal
  printf 'new memory\n' >"$a/memories/memory/proj/new.md"
  mkdir -p "$a/memories/findings"
  printf 'finding\n' >"$a/memories/findings/f.md"
  printf 'tool failure log\n' >"$a/memories/tool-failures.jsonl"
  printf 'doc\n' >"$a/docs/page.md"
  sync "$a"
  check "normal: exit 0" "$?" 0
  sync "$b"
  check "normal: second machine exit 0" "$?" 0
  check "normal: memory reached b" "$(has "$b/memories/memory/proj/new.md" 'new memory')" yes
  check "normal: finding reached b" "$(has "$b/memories/findings/f.md" 'finding')" yes
  check "normal: docs reached b" "$(has "$b/docs/page.md" 'doc')" yes
  check "normal: unlisted file not committed" "$(git -C "$world/memories.git" ls-tree main --name-only | grep -c tool-failures)" 0
  check "normal: commit message" "$(git -C "$world/memories.git" log -1 --format=%s main | grep -cE '^sync: [^ ]+ [0-9]{4}-[0-9]{2}-[0-9]{2}')" 1
}

test_secret_blocked() {
  new_world secret
  printf 'token %s\n' "$fake_token" >"$a/memories/memory/proj/leak.md"
  printf 'clean\n' >"$a/memories/memory/proj/clean.md"
  mkdir -p "$a/memories/findings/repros"
  printf 'token %s\n' "$fake_token" >"$a/memories/findings/repros/sample-repro.mjs"
  SYNC_ALLOWLIST_FILE="findings/repros/sample-repro.mjs" sync "$a"
  check "secret: exit 0" "$?" 0
  local tree
  tree=$(git -C "$world/memories.git" ls-tree -r main --name-only)
  check "secret: blocked file not pushed" "$(grep -c 'leak.md' <<<"$tree")" 0
  check "secret: clean file pushed" "$(grep -c 'clean.md' <<<"$tree")" 1
  check "secret: allowlisted file pushed" "$(grep -c 'sample-repro.mjs' <<<"$tree")" 1
  check "secret: file kept on disk" "$(has "$a/memories/memory/proj/leak.md" "$fake_token")" yes
  check "secret: log has one line" "$(log_lines "$a")" 1
  check "secret: log names the file" "$(has "$a/memories/sync-blocked.log" 'leak.md')" yes
  check "secret: log never holds the token" "$(has "$a/memories/sync-blocked.log" "$fake_token")" no
  SYNC_ALLOWLIST_FILE="findings/repros/sample-repro.mjs" sync "$a"
  check "secret: repeat run does not log again" "$(log_lines "$a")" 1
}

test_secret_in_hook_commit() {
  new_world hookcommit
  local before
  before=$(head_of "$world/memories.git")
  printf 'token %s\n' "$fake_token" >"$a/memories/memory/proj/hooked.md"
  git -C "$a/memories" add -A memory
  git -C "$a/memories" -c user.email=a@t -c user.name=a commit -q -m 'memory: hooked.md'
  sync "$a"
  check "hook commit: exit nonzero" "$?" 1
  check "hook commit: nothing pushed" "$(head_of "$world/memories.git")" "$before"
  check "hook commit: logged" "$(has "$a/memories/sync-blocked.log" 'gate-history memories')" yes
}

test_union_merge() {
  new_world union
  printf '{"tag":"from-a"}\n' >>"$a/memories/friction.jsonl"
  printf '{"tag":"from-b"}\n' >>"$b/memories/friction.jsonl"
  printf -- '- [a](a.md)\n' >>"$a/memories/memory/proj/MEMORY.md"
  printf -- '- [b](b.md)\n' >>"$b/memories/memory/proj/MEMORY.md"
  sync "$a"
  check "union: a exit 0" "$?" 0
  sync "$b"
  check "union: b exit 0" "$?" 0
  sync "$a"
  check "union: a pulls exit 0" "$?" 0
  for machine in "$a" "$b"; do
    check "union: friction has a's line" "$(has "$machine/memories/friction.jsonl" 'from-a')" yes
    check "union: friction has b's line" "$(has "$machine/memories/friction.jsonl" 'from-b')" yes
    check "union: MEMORY has a's line" "$(has "$machine/memories/memory/proj/MEMORY.md" '[a]')" yes
    check "union: MEMORY has b's line" "$(has "$machine/memories/memory/proj/MEMORY.md" '[b]')" yes
  done
  check "union: no markers" "$(grep -cE '^(<<<<<<<|>>>>>>>)' "$a/memories/friction.jsonl")" 0
}

test_rebase_conflict() {
  new_world conflict
  local remote_before
  printf 'version from a\n' >"$a/memories/memory/proj/note.md"
  sync "$a"
  check "conflict: a exit 0" "$?" 0
  remote_before=$(head_of "$world/memories.git")
  printf 'version from b\n' >"$b/memories/memory/proj/note.md"
  sync "$b"
  check "conflict: b exit nonzero" "$?" 1
  check "conflict: remote untouched" "$(head_of "$world/memories.git")" "$remote_before"
  check "conflict: no rebase left behind" "$([ -e "$b/memories/.git/rebase-merge" ] && echo yes || echo no)" no
  check "conflict: b's text kept" "$(cat "$b/memories/memory/proj/note.md")" 'version from b'
  check "conflict: no markers in tree" "$(grep -c '<<<<<<<' "$b/memories/memory/proj/note.md")" 0
  check "conflict: logged" "$(has "$b/memories/sync-blocked.log" 'rebase-conflict memories')" yes
  check "conflict: b's other repo still clean" "$(git -C "$b/docs" status --porcelain | wc -l | tr -d ' ')" 0
}

test_autostash_conflict() {
  new_world autostash
  printf 'b edited this line\n' >"$b/memories/memory/proj/note.md"
  sync "$b"
  check "autostash: b exit 0" "$?" 0
  printf 'a edited with token %s\n' "$fake_token" >"$a/memories/memory/proj/note.md"
  sync "$a"
  local rc=$?
  check "autostash: exit nonzero" "$rc" 1
  check "autostash: logged" "$(has "$a/memories/sync-blocked.log" 'autostash-conflict memories')" yes
  check "autostash: local edit recoverable" "$(git -C "$a/memories" stash show -p stash@{0} 2>/dev/null | grep -c "$fake_token")" 1
  check "autostash: token never pushed" "$(git -C "$world/memories.git" log -p --all | grep -c "$fake_token")" 0
  sync "$a"
  check "autostash: second run refuses unmerged tree" "$?" 1
  check "autostash: second run logged" "$(has "$a/memories/sync-blocked.log" 'unmerged-paths memories')" yes
  check "autostash: markers never pushed" "$(git -C "$world/memories.git" log -p --all | grep -c '<<<<<<<')" 0
}

test_locks() {
  new_world locks
  local before
  before=$(head_of "$world/memories.git")
  printf 'x\n' >"$a/memories/memory/proj/locked.md"
  mkdir -p "$a/.cache/sync-knowledge"
  if command -v flock >/dev/null 2>&1; then
    flock "$a/.cache/sync-knowledge/lock" sleep 3 &
    local holder=$!
    sleep 0.5
    sync "$a"
    check "flock: held lock exits 0" "$?" 0
    check "flock: held lock does no work" "$(head_of "$world/memories.git")" "$before"
    wait "$holder"
  fi

  local shim="$world/shim"
  mkdir -p "$shim"
  for path_dir in $(printf '%s' "$PATH" | tr ':' ' '); do
    for tool in "$path_dir"/*; do
      name=$(basename "$tool")
      [ "$name" = flock ] || [ -e "$shim/$name" ] || ln -s "$tool" "$shim/$name" 2>/dev/null
    done
  done
  local no_flock="$shim"
  mkdir "$a/.cache/sync-knowledge/lock.d"
  printf '%s\n' "$$" >"$a/.cache/sync-knowledge/lock.d/pid"
  HOME="$a" PATH="$no_flock" "$script"
  check "mkdir lock: live holder exits 0" "$?" 0
  check "mkdir lock: live holder blocks work" "$(head_of "$world/memories.git")" "$before"
  printf '4194999\n' >"$a/.cache/sync-knowledge/lock.d/pid"
  HOME="$a" PATH="$no_flock" "$script"
  check "mkdir lock: stale holder taken over" "$?" 0
  check "mkdir lock: work happened" "$(git -C "$world/memories.git" ls-tree -r main --name-only | grep -c locked.md)" 1
  check "mkdir lock: released" "$([ -e "$a/.cache/sync-knowledge/lock.d" ] && echo yes || echo no)" no
}

test_pull_only() {
  new_world pullonly
  printf 'from a\n' >"$a/memories/memory/proj/fresh.md"
  sync "$a"
  printf 'unsynced local\n' >"$b/memories/memory/proj/local.md"
  local output
  output=$(sync "$b" --pull-only 2>&1)
  check "pull-only: silent" "$output" ""
  check "pull-only: pulled" "$(has "$b/memories/memory/proj/fresh.md" 'from a')" yes
  check "pull-only: does not commit local files" "$(git -C "$b/memories" status --porcelain | grep -c local.md)" 1
  printf 'version one\n' >"$b/memories/memory/proj/note.md"
  git -C "$b/memories" add -A
  git -C "$b/memories" -c user.email=b@t -c user.name=b commit -q -m 'local edit'
  printf 'version two\n' >"$a/memories/memory/proj/note.md"
  sync "$a"
  output=$(sync "$b" --pull-only 2>&1)
  check "pull-only: conflict silent" "$output" ""
  check "pull-only: rebase aborted" "$([ -e "$b/memories/.git/rebase-merge" ] && echo yes || echo no)" no
}

test_sync_branch() {
  new_world branch
  for repo in memories docs; do
    git -C "$a/$repo" checkout -q -b sync/test
  done
  printf 'x\n' >"$a/memories/memory/proj/onbranch.md"
  local main_before
  main_before=$(head_of "$world/memories.git")
  SYNC_BRANCH=sync/test sync "$a"
  check "branch: exit 0" "$?" 0
  check "branch: main unchanged" "$(head_of "$world/memories.git")" "$main_before"
  check "branch: pushed to named branch" "$(git -C "$world/memories.git" ls-tree -r sync/test --name-only | grep -c onbranch)" 1
  git -C "$b/memories" checkout -q -b other
  sync "$b"
  check "branch: wrong local branch fails" "$?" 1
  check "branch: wrong branch logged" "$(has "$b/memories/sync-blocked.log" 'wrong-branch memories')" yes
}

test_docs_gitignore_guard() {
  new_world docsguard
  printf 'SECRET=1\n' >"$a/docs/.env"
  mkdir -p "$a/docs/node_modules/pkg"
  printf 'x\n' >"$a/docs/node_modules/pkg/index.js"
  printf 'page\n' >"$a/docs/page.md"
  sync "$a"
  check "docs guard: allowed with .gitignore" "$?" 0
  check "docs guard: ignored files stay local" "$(git -C "$world/docs.git" ls-tree -r main --name-only | grep -cE '\.env|node_modules')" 0
  git -C "$b/docs" rm -q --cached .gitignore
  rm "$b/docs/.gitignore"
  printf 'SECRET=2\n' >"$b/docs/.env"
  sync "$b"
  check "docs guard: missing ignore fails" "$?" 1
  check "docs guard: logged" "$(has "$b/memories/sync-blocked.log" 'docs-gitignore-lacks')" yes
  check "docs guard: .env not pushed" "$(git -C "$world/docs.git" ls-tree -r main --name-only | grep -c '\.env')" 0
}

test_gate_edge_cases() {
  new_world edges
  printf 'token %s\n' "$fake_token" >"$a/docs/:leak.md"
  printf 'clean\n' >"$a/docs/x1.md"
  printf 'token %s\n' "$fake_token" >"$a/docs/x[1].md"
  printf 'token-free\n' >"$a/memories/memory/proj/$fake_token.md"
  printf 'sync-knowledge-scan-failed is a harmless mention\n' >"$a/memories/memory/proj/mention.md"
  sync "$a"
  check "edges: exit 0" "$?" 0
  local tree
  tree=$(git -C "$world/docs.git" ls-tree -r main --name-only)
  check "edges: colon file blocked" "$(grep -c 'leak.md' <<<"$tree")" 0
  check "edges: bracket file blocked" "$(grep -cF 'x[1].md' <<<"$tree")" 0
  check "edges: neighbour of bracket file pushed" "$(grep -c '^x1.md' <<<"$tree")" 1
  check "edges: token file name not pushed" "$(git -C "$world/memories.git" ls-tree -r main --name-only | grep -c "$fake_token")" 0
  check "edges: log never holds a token name" "$(has "$a/memories/sync-blocked.log" "$fake_token")" no
  check "edges: hashed path logged" "$(has "$a/memories/sync-blocked.log" 'path-sha:')" yes
  check "edges: marker text is ordinary content" "$(git -C "$world/memories.git" ls-tree -r main --name-only | grep -c 'mention.md')" 1
}

test_commit_message_with_token() {
  new_world message
  local before
  before=$(head_of "$world/memories.git")
  printf 'clean\n' >"$a/memories/memory/proj/m.md"
  git -C "$a/memories" add -A memory
  git -C "$a/memories" -c user.email=a@t -c user.name=a commit -q -m "memory: $fake_token"
  sync "$a"
  check "message: exit nonzero" "$?" 1
  check "message: nothing pushed" "$(head_of "$world/memories.git")" "$before"
  check "message: logged" "$(has "$a/memories/sync-blocked.log" 'gate-message memories')" yes
}

test_merge_commit_token_on_new_branch() {
  new_world mergetoken
  for repo in memories docs; do
    git -C "$a/$repo" checkout -q -b sync/test
  done
  local m="$a/memories"
  git -C "$m" checkout -q -b side
  printf 'side\n' >"$m/memory/proj/side.md"
  git -C "$m" add -A
  git -C "$m" -c user.email=a@t -c user.name=a commit -q -m side
  git -C "$m" checkout -q sync/test
  git -C "$m" -c user.email=a@t -c user.name=a merge -q --no-ff --no-commit side
  printf 'token %s\n' "$fake_token" >"$m/memory/proj/only-in-merge.md"
  git -C "$m" add -A
  git -C "$m" -c user.email=a@t -c user.name=a commit -q -m 'merge side'
  SYNC_BRANCH=sync/test sync "$a"
  check "merge token: exit nonzero" "$?" 1
  check "merge token: branch not created" "$(git -C "$world/memories.git" branch --list sync/test | wc -l | tr -d ' ')" 0
  check "merge token: refused as local merge" "$(has "$a/memories/sync-blocked.log" 'local-merge-commit memories')" yes
}

test_local_merge_is_kept() {
  new_world localmerge
  local m="$a/memories" before head_before
  before=$(head_of "$world/memories.git")
  git -C "$m" checkout -q -b side
  printf 'side\n' >"$m/memory/proj/side.md"
  git -C "$m" add -A
  git -C "$m" -c user.email=a@t -c user.name=a commit -q -m side
  git -C "$m" checkout -q main
  git -C "$m" -c user.email=a@t -c user.name=a merge -q --no-ff --no-edit side
  head_before=$(git -C "$m" rev-parse HEAD)
  sync "$a"
  check "local merge: exit nonzero" "$?" 1
  check "local merge: history kept" "$(git -C "$m" rev-parse HEAD)" "$head_before"
  check "local merge: nothing pushed" "$(head_of "$world/memories.git")" "$before"
  check "local merge: logged" "$(has "$a/memories/sync-blocked.log" 'local-merge-commit memories')" yes
}

test_hook_does_not_commit_blocked_file() {
  new_world hookgate
  local hook_script="$script_dir/../claude/scripts/sync-shared-memory.sh"
  mkdir -p "$a/.agents/hooks"
  cp "$script" "$a/.agents/hooks/"
  printf 'token %s\n' "$fake_token" >"$a/memories/memory/proj/blocked.md"
  printf 'clean\n' >"$a/memories/memory/proj/ok.md"
  printf '{"tool_input":{"file_path":"%s"}}' "$a/memories/memory/proj/ok.md" | HOME="$a" "$hook_script"
  for _ in $(seq 1 20); do
    git -C "$world/memories.git" ls-tree -r main --name-only | grep -q 'ok.md' && break
    sleep 0.5
  done
  check "hook gate: clean file pushed" "$(git -C "$world/memories.git" ls-tree -r main --name-only | grep -c 'ok.md')" 1
  check "hook gate: blocked file not in local history" "$(git -C "$a/memories" log --all --name-only --format= | grep -c 'blocked.md')" 0
  check "hook gate: token not on remote" "$(git -C "$world/memories.git" log -p --all | grep -c "$fake_token")" 0
  printf 'clean\n' >"$a/memories/memory/proj/other.md"
  printf 'token-free\n' >"$a/memories/memory/proj/$fake_token.md"
  printf '{"tool_input":{"file_path":"%s"}}' "$a/memories/memory/proj/$fake_token.md" | HOME="$a" "$hook_script"
  check "hook gate: token file name stays out of the subject" "$(git -C "$a/memories" log --all --format=%B | grep -c "$fake_token")" 0
}

test_crashed_rebase_recovers() {
  new_world crash
  local m="$b/memories"
  printf 'from a\n' >"$a/memories/memory/proj/note.md"
  sync "$a"
  printf 'from b\n' >"$m/memory/proj/note.md"
  git -C "$m" add -A
  git -C "$m" -c user.email=b@t -c user.name=b commit -q -m 'b edit'
  git -C "$m" -c user.email=b@t -c user.name=b pull -q --rebase origin main >/dev/null 2>&1
  check "crash: rebase is stuck before the run" "$([ -d "$m/.git/rebase-merge" ] && echo yes || echo no)" yes
  : >"$m/.git/sync-knowledge-rebasing"
  sync "$b"
  check "crash: stale rebase aborted" "$([ -d "$m/.git/rebase-merge" ] && echo yes || echo no)" no
  check "crash: marker removed" "$([ -e "$m/.git/sync-knowledge-rebasing" ] && echo yes || echo no)" no
  check "crash: back on main" "$(git -C "$m" symbolic-ref --short HEAD)" main
  git -C "$m" -c user.email=b@t -c user.name=b pull -q --rebase origin main >/dev/null 2>&1
  sync "$b"
  check "crash: foreign rebase left alone" "$([ -d "$m/.git/rebase-merge" ] && echo yes || echo no)" yes
  check "crash: foreign rebase logged" "$(has "$m/sync-blocked.log" 'operation-in-progress memories')" yes
}

test_no_force_push() {
  check "no force: script has no force flag" "$(grep -cE -- 'push.*(--force|--force-with-lease| -f\b|\+refs|\+HEAD)' "$script")" 0
  check "no force: no no-verify" "$(grep -c -- '--no-verify' "$script")" 0
}

test_memory_hook_starts_sync() {
  new_world hook
  local hook_script="$script_dir/../claude/scripts/sync-shared-memory.sh"
  mkdir -p "$a/.agents/hooks"
  cp "$script" "$a/.agents/hooks/"
  printf 'hook write\n' >"$a/memories/memory/proj/hooked-write.md"
  local started rc
  started=$(date +%s)
  printf '{"tool_input":{"file_path":"%s"}}' "$a/memories/memory/proj/hooked-write.md" | HOME="$a" "$hook_script"
  rc=$?
  check "hook: exit 0" "$rc" 0
  check "hook: returns without waiting for the sync" "$(($(date +%s) - started <= 3))" 1
  for _ in $(seq 1 20); do
    git -C "$world/memories.git" ls-tree -r main --name-only | grep -q hooked-write && break
    sleep 0.5
  done
  check "hook: background sync pushed" "$(git -C "$world/memories.git" ls-tree -r main --name-only | grep -c hooked-write)" 1
  printf '{"tool_input":{"file_path":"/elsewhere/file"}}' | HOME="$a" "$hook_script"
  check "hook: unrelated path exits 0" "$?" 0
}

test_fetch_hang_never_touches_a_rebase() {
  new_world fetchhang
  local real_git shim="$world/git-shim" calls="$world/git-calls" started elapsed rc
  real_git=$(command -v git)
  mkdir -p "$shim"
  cat >"$shim/git" <<SHIM
#!/bin/bash
printf '%s %s\n' "\$(basename "\$PWD")" "\$*" >>"$calls"
case "\$1:\$(basename "\$PWD")" in
  fetch:memories) exec sleep 60 ;;
  rebase:docs) sleep 6 ;;
esac
exec "$real_git" "\$@"
SHIM
  chmod +x "$shim/git"
  printf 'from a\n' >"$a/memories/memory/proj/fresh.md"
  printf 'from a\n' >"$a/docs/fresh.md"
  sync "$a"
  git -C "$b/memories" -c user.email=b@t -c user.name=b commit -q --allow-empty -m 'local b'
  local local_head
  local_head=$(git -C "$b/memories" rev-parse HEAD)
  started=$(date +%s)
  HOME="$b" PATH="$shim:$PATH" "$script" --pull-only
  rc=$?
  elapsed=$(($(date +%s) - started))
  check "fetch hang: exit nonzero" "$rc" 1
  check "fetch hang: timeout ends it" "$((elapsed < 30))" 1
  check "fetch hang: logged" "$(has "$b/memories/sync-blocked.log" 'pull-failed memories')" yes
  check "fetch hang: no rebase started" "$(grep -c '^memories rebase' "$calls")" 0
  check "fetch hang: no rebase left behind" "$([ -e "$b/memories/.git/rebase-merge" ] && echo yes || echo no)" no
  check "fetch hang: marker absent" "$([ -e "$b/memories/.git/sync-knowledge-rebasing" ] && echo yes || echo no)" no
  check "fetch hang: local commit untouched" "$(git -C "$b/memories" rev-parse HEAD)" "$local_head"
  check "fetch hang: rebase slower than the fetch timeout still finishes" "$(has "$b/docs/fresh.md" 'from a')" yes
  check "fetch hang: slow rebase never aborted" "$(grep -c '^docs rebase --abort' "$calls")" 0
}

pull_knowledge() {
  HOME="$1" SYNC_BRANCH="${2:-main}" "$script_dir/../claude/scripts/pull-knowledge.sh"
}
context_field() {
  python3 -c 'import json,sys; print(json.load(sys.stdin)["hookSpecificOutput"][sys.argv[1]])' "$1"
}

test_session_start_notice() {
  new_world notice
  mkdir -p "$a/.agents/hooks" "$b/.agents/hooks"
  cp "$script" "$a/.agents/hooks/"
  cp "$script" "$b/.agents/hooks/"
  local output rc
  output=$(pull_knowledge "$a")
  rc=$?
  check "notice: exit 0" "$rc" 0
  check "notice: clean machine stays silent" "$output" ""

  printf '2026-11-01T10:00:00+0000 host push-failed memories local=abc\n' >"$a/memories/sync-blocked.log"
  output=$(pull_knowledge "$a")
  check "notice: event name" "$(context_field hookEventName <<<"$output")" SessionStart
  check "notice: counts the line" "$(grep -c '1 unresolved line(s) in ~/memories/sync-blocked.log (push-failed)' <<<"$(context_field additionalContext <<<"$output")")" 1

  sync "$a"
  check "notice: full sync exit 0" "$?" 0
  check "notice: resolved line removed" "$(has "$a/memories/sync-blocked.log" 'push-failed')" no
  check "notice: silent after a successful sync" "$(pull_knowledge "$a")" ""

  printf 'token %s\n' "$fake_token" >"$a/memories/memory/proj/leak.md"
  sync "$a"
  output=$(pull_knowledge "$a")
  check "notice: open gate line surfaces" "$(grep -c '(gate)' <<<"$(context_field additionalContext <<<"$output")")" 1
  check "notice: never quotes the token" "$(grep -c "$fake_token" <<<"$output")" 0
  rm "${a:?}/memories/memory/proj/leak.md"
  sync "$a"
  check "notice: fixed file drops off the log" "$(has "$a/memories/sync-blocked.log" 'leak.md')" no

  printf 'from a\n' >"$a/memories/memory/proj/note.md"
  sync "$a"
  printf 'from b\n' >"$b/memories/memory/proj/note.md"
  git -C "$b/memories" add -A
  git -C "$b/memories" -c user.email=b@t -c user.name=b commit -q -m 'b edit'
  output=$(pull_knowledge "$b")
  check "notice: diverged repo named" "$(grep -c 'memories diverged from origin/main and could not pull' <<<"$(context_field additionalContext <<<"$output")")" 1

  git -C "$b/memories" -c user.email=b@t -c user.name=b pull -q --rebase origin main >/dev/null 2>&1
  output=$(pull_knowledge "$b")
  check "notice: foreign rebase named" "$(grep -c 'memories is mid-rebase' <<<"$(context_field additionalContext <<<"$output")")" 1
  check "notice: foreign rebase left in place" "$([ -d "$b/memories/.git/rebase-merge" ] && echo yes || echo no)" yes
}

link_world() {
  link_home="$root/$1"
  mkdir -p "$link_home/memories/memory/shared" "$link_home/.claude/projects/-proj"
  printf 'store\n' >"$link_home/memories/memory/shared/same.md"
  link_memory="$link_home/.claude/projects/-proj/memory"
}
link_cmd() { HOME="$link_home" "$script_dir/link-claude-memory.sh" "$@"; }
link_is_symlink() { [ -L "$link_memory" ] && echo yes || echo no; }

test_link_claude_memory() {
  link_world link-empty
  link_cmd -- 2>/dev/null
  check "link: rejects a stray flag" "$?" 2
  link_cmd '-proj=shared' >/dev/null
  check "link: no memory dir exit 0" "$?" 0
  check "link: creates the symlink" "$(readlink "$link_memory")" "$link_home/memories/memory/shared"
  link_cmd '-proj=shared' >/dev/null
  check "link: idempotent exit 0" "$?" 0
  check "link: still a symlink after rerun" "$(link_is_symlink)" yes
  link_cmd '-absent=shared' >/dev/null
  check "link: unknown project skipped" "$?" 0
  check "link: unknown project not created" "$([ -e "$link_home/.claude/projects/-absent" ] && echo yes || echo no)" no

  link_world link-identical
  mkdir -p "$link_memory"
  printf 'store\n' >"$link_memory/same.md"
  link_cmd '-proj=shared' >/dev/null
  check "link: identical files replaced" "$(link_is_symlink)" yes
  check "link: no leftovers for identical files" "$(find "$link_home/.claude/projects/-proj" -name 'memory.pre-link*' | wc -l | tr -d ' ')" 0

  link_world link-missing
  mkdir -p "$link_memory/sub"
  printf 'only local\n' >"$link_memory/sub/only-local.md"
  printf 'store\n' >"$link_memory/same.md"
  local output
  output=$(link_cmd '-proj=shared' 2>&1)
  check "link: missing file refused" "$?" 1
  check "link: refusal lists the file" "$(grep -c 'missing from store: sub/only-local.md' <<<"$output")" 1
  check "link: refused dir left alone" "$(link_is_symlink)" no
  check "link: refused file kept" "$(has "$link_memory/sub/only-local.md" 'only local')" yes
  link_cmd --dry-run --merge '-proj=shared' >/dev/null
  check "link: dry run links nothing" "$(link_is_symlink)" no
  check "link: dry run copies nothing" "$([ -e "$link_home/memories/memory/shared/sub/only-local.md" ] && echo yes || echo no)" no
  link_cmd --merge '-proj=shared' >/dev/null
  check "link: merge exit 0" "$?" 0
  check "link: merge copies the file first" "$(has "$link_home/memories/memory/shared/sub/only-local.md" 'only local')" yes
  check "link: merge leaves a symlink" "$(link_is_symlink)" yes
  check "link: merged file reachable through the link" "$(has "$link_memory/sub/only-local.md" 'only local')" yes

  link_world link-differs
  mkdir -p "$link_memory"
  printf 'local version\n' >"$link_memory/same.md"
  output=$(link_cmd '-proj=shared' 2>&1)
  check "link: differing file refused" "$?" 1
  check "link: refusal names the differing file" "$(grep -c 'differs from store: same.md' <<<"$output")" 1
  link_cmd --merge '-proj=shared' >/dev/null
  check "link: merge exit 0 despite differing file" "$?" 0
  check "link: merge never overwrites the store" "$(cat "$link_home/memories/memory/shared/same.md")" store
  check "link: local version preserved beside the link" "$(cat "$link_home"/.claude/projects/-proj/memory.pre-link-*/same.md)" 'local version'

  link_world link-foreign
  mkdir -p "$link_home/elsewhere"
  ln -s "$link_home/elsewhere" "$link_memory"
  link_cmd '-proj=shared' 2>/dev/null
  check "link: foreign symlink refused" "$?" 1
  check "link: foreign symlink kept" "$(readlink "$link_memory")" "$link_home/elsewhere"

  link_world link-config-dir
  mkdir -p "$link_home/alt/projects/-proj"
  HOME="$link_home" CLAUDE_CONFIG_DIR="$link_home/alt" "$script_dir/link-claude-memory.sh" '-proj=shared' >/dev/null
  check "link: honors CLAUDE_CONFIG_DIR" "$([ -L "$link_home/alt/projects/-proj/memory" ] && echo yes || echo no)" yes
}

test_normal_sync
test_secret_blocked
test_secret_in_hook_commit
test_union_merge
test_rebase_conflict
test_autostash_conflict
test_locks
test_pull_only
test_sync_branch
test_docs_gitignore_guard
test_gate_edge_cases
test_commit_message_with_token
test_merge_commit_token_on_new_branch
test_local_merge_is_kept
test_hook_does_not_commit_blocked_file
test_crashed_rebase_recovers
test_no_force_push
test_memory_hook_starts_sync
test_fetch_hang_never_touches_a_rebase
test_session_start_notice
test_link_claude_memory

printf '\n%d failure(s)\n' "$failures"
[ "$failures" -eq 0 ]
