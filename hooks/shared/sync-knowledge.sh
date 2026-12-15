#!/usr/bin/env bash
# Keeps ~/memories and ~/docs current across machines: commit, rebase, push.
# Runs from the timer and after memory writes; --pull-only is the SessionStart variant.
set -uo pipefail
export GIT_TERMINAL_PROMPT=0
export GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-ssh -o BatchMode=yes -o ConnectTimeout=15}"
# A file named ":x" or "x[1]" must reach git as that literal name, or the gate scans nothing.
export GIT_LITERAL_PATHSPECS=1

mode="${1:-}"

branch="${SYNC_BRANCH:-main}"
host=$(hostname -s)
state_dir="$HOME/.cache/sync-knowledge"
mkdir -p "$state_dir"
if [ -d "$HOME/memories" ]; then
  blocked_log="$HOME/memories/sync-blocked.log"
else
  blocked_log="$state_dir/sync-blocked.log"
fi

memories_paths="memory findings friction.jsonl friction-scanned.tsv friction-scans.md .gitignore .gitattributes"
allowlisted_memories_file="${SYNC_ALLOWLIST_FILE:-}"
secret_rules=(
  '-----BEGIN [A-Z ]*PRIVATE KEY'
  'ghp_[A-Za-z0-9]{20,}'
  'github_pat_'
  'gho_[A-Za-z0-9]{20,}'
  'xox[bpas]-[0-9A-Za-z-]{10,}'
  'sk-[A-Za-z0-9]{20,}'
  'sk-ant-[A-Za-z0-9_-]{20,}'
  'sk-proj-[A-Za-z0-9_-]{20,}'
  'gh[su]_[A-Za-z0-9]{20,}'
  'whsec_[A-Za-z0-9]{20,}'
  'sk_live_'
  'rk_live_'
  'AKIA[0-9A-Z]{16}'
  'AIza[0-9A-Za-z_-]{30,}'
  'npm_[A-Za-z0-9]{30,}'
  'eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.'
  'lin_api_'
)

# Long-lived git children (gc, credential helpers) must not inherit the flock descriptor.
git() { command git "$@" 9>&-; }

with_timeout() {
  local seconds="$1"
  shift
  perl -e 'alarm shift; exec { $ARGV[0] } @ARGV or exit 127' "$seconds" "$@" 9>&-
}

log_blocked() {
  grep "^$(date '+%Y-%m-%d')" "$blocked_log" 2>/dev/null | grep -qF -- "$1" && return 0
  printf '%s %s %s\n' "$(date '+%Y-%m-%dT%H:%M:%S%z')" "$host" "$1" >>"$blocked_log"
}

# The log holds open problems only: the SessionStart notice treats every remaining line as unresolved.
repo_failure_kinds="missing|not-a-synced-clone|operation-in-progress|unmerged-paths|wrong-branch|local-merge-commit|stage-failed|commit-failed|remote-unreachable|rebase-conflict|pull-failed|autostash-conflict|gate-message|gate-history|push-failed"

forget_blocked() {
  [ -f "$blocked_log" ] || return 0
  local kept
  kept=$(LC_ALL=C grep -avE -e "^[^ ]+ [^ ]+ ($1)( |\$)" "$blocked_log")
  if [ -n "$kept" ]; then
    printf '%s\n' "$kept" >"$blocked_log"
  else
    : >"$blocked_log"
  fi
}

lock_dir="$state_dir/lock.d"

mkdir_lock_is_stale_at() {
  local pid
  pid=$(cat "$1/pid" 2>/dev/null)
  [ -n "$(find "$1" -maxdepth 0 -mmin +60 2>/dev/null)" ] && return 0
  [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null
}

acquire_lock() {
  if command -v flock >/dev/null 2>&1; then
    exec 9>"$state_dir/lock"
    flock -n 9
    return
  fi
  if ! mkdir "$lock_dir" 2>/dev/null; then
    mkdir_lock_is_stale_at "$lock_dir" || return 1
    mv "$lock_dir" "$lock_dir.$$" 2>/dev/null || return 1
    # Another process may have replaced the stale lock between the check and the mv.
    if ! mkdir_lock_is_stale_at "$lock_dir.$$"; then
      mv "$lock_dir.$$" "$lock_dir" 2>/dev/null
      return 1
    fi
    rm -rf "$lock_dir.$$"
    mkdir "$lock_dir" 2>/dev/null || return 1
  fi
  printf '%s\n' "$$" >"$lock_dir/pid"
  trap '[ "$(cat "$lock_dir/pid" 2>/dev/null)" = "$$" ] && rm -rf "$lock_dir"' EXIT
}

joined_secret_rules=$(IFS='|'; printf '%s' "${secret_rules[*]}")

is_allowlisted() {
  [ -n "$allowlisted_memories_file" ] && [ "$1" = "memories" ] && [ "$2" = "$allowlisted_memories_file" ]
}

# Random per run, so a file that merely mentions the marker is not read as a failed scan.
scan_failed_marker="sync-knowledge-scan-failed-$$-$RANDOM"

added_lines() {
  LC_ALL=C grep -a '^+'
}

# Each scanner takes the command producing the diff. A failing command counts as a hit, so an unreadable diff never passes.
# grep -c reads to the end: grep -q would SIGPIPE the writer, and pipefail would then report no match.
secret_in() {
  local matches
  matches=$({ "$@" || printf '+%s\n' "$scan_failed_marker"; } | added_lines | LC_ALL=C grep -acE -e "$joined_secret_rules|$scan_failed_marker")
  [ "${matches:-1}" -gt 0 ]
}

first_secret_rule() {
  local added rule
  added=$({ "$@" || printf '+%s\n' "$scan_failed_marker"; } | LC_ALL=C tr -d '\000' | added_lines)
  for rule in "${secret_rules[@]}" "$scan_failed_marker"; do
    if LC_ALL=C grep -aEq -e "$rule" <<<"$added"; then
      printf '%s' "$rule"
      return 0
    fi
  done
  return 1
}

# A token can be the file name itself, and the log must never hold one.
loggable_path() {
  if LC_ALL=C grep -aEq -e "$joined_secret_rules" <<<"$1"; then
    printf 'path-sha:%s' "$(git hash-object --stdin <<<"$1")"
  else
    printf '%s' "$1"
  fi
}

staged_diff() {
  git diff --cached --no-color --no-ext-diff --text --no-renames -U0 "$@"
}

outgoing_diff() {
  git log -p -m --format= --no-color --no-ext-diff --text --no-renames -U0 "$@"
}

outgoing_messages() {
  git log --format=%B "$@" | sed 's/^/+/'
}

gate_staged() {
  local name="$1" file rule staged=()
  secret_in staged_diff || return 0
  while IFS= read -r -d '' file; do
    staged+=("$file")
  done < <(git diff --cached --name-only --no-renames -z --diff-filter=d)
  [ "${#staged[@]}" -gt 0 ] || return 0
  for file in "${staged[@]}"; do
    is_allowlisted "$name" "$file" && continue
    secret_in staged_diff -- "$file" || continue
    rule=$(first_secret_rule staged_diff -- "$file")
    log_blocked "gate $name $(loggable_path "$file") rule=$rule blob=$(git rev-parse --short ":$file")"
    git reset -q -- "$file"
  done
}

# Commits made outside this script (the memory hook) reach the push without passing gate_staged.
outgoing_is_clean() {
  local name="$1" file rule clean=0
  shift
  if secret_in outgoing_messages "$@"; then
    log_blocked "gate-message $name head=$(git rev-parse --short HEAD)"
    clean=1
  fi
  secret_in outgoing_diff "$@" || return "$clean"
  while IFS= read -r -d '' file; do
    [ -n "$file" ] || continue
    is_allowlisted "$name" "$file" && continue
    secret_in outgoing_diff "$@" -- "$file" || continue
    rule=$(first_secret_rule outgoing_diff "$@" -- "$file")
    log_blocked "gate-history $name $(loggable_path "$file") rule=$rule head=$(git rev-parse --short HEAD)"
    clean=1
  done < <(git log -m --format= --name-only --no-renames -z "$@")
  return "$clean"
}

# git add -A in ~/docs is only safe once .gitignore keeps these out; on a machine where it does not, skip the repo.
docs_ignores_unsafe_paths() {
  GIT_LITERAL_PATHSPECS=0 git check-ignore -q -- probe/node_modules/x && GIT_LITERAL_PATHSPECS=0 git check-ignore -q -- probe/.env
}

stage_changes() {
  local name="$1" path
  if [ "$name" = "docs" ]; then
    git add -A
    return
  fi
  for path in $memories_paths; do
    GIT_LITERAL_PATHSPECS=0 git check-ignore -q -- "$path" && continue
    if [ -e "$path" ] || git ls-files --error-unmatch -- "$path" >/dev/null 2>&1; then
      git add -A -- "$path" || return 1
    fi
  done
}

rebase_in_progress() {
  [ -d "$(git rev-parse --git-path rebase-merge)" ] || [ -d "$(git rev-parse --git-path rebase-apply)" ]
}

pull() {
  local name="$1" seconds="$2" local_head stashes_before marker
  local_head=$(git rev-parse --short HEAD)
  if ! with_timeout "$seconds" git fetch -q origin "$branch" >/dev/null 2>&1; then
    log_blocked "pull-failed $name local=$local_head"
    return 1
  fi
  stashes_before=$(git stash list | wc -l)
  marker=$(git rev-parse --git-path sync-knowledge-rebasing)
  : >"$marker"
  # No timeout: the alarm kills only the parent, and aborting would then run against a rebase still applying.
  if ! git rebase -q --autostash FETCH_HEAD >/dev/null 2>&1; then
    if rebase_in_progress; then
      git rebase --abort
      log_blocked "rebase-conflict $name local=$local_head remote=$(git rev-parse --short FETCH_HEAD 2>/dev/null)"
    else
      log_blocked "pull-failed $name local=$local_head"
    fi
    rm -f "$marker"
    return 1
  fi
  rm -f "$marker"
  if [ "$(git stash list | wc -l)" -gt "$stashes_before" ]; then
    log_blocked "autostash-conflict $name local=$local_head see-git-stash"
    return 1
  fi
}

remote_branch_exists() {
  with_timeout 30 git ls-remote --exit-code -q origin "refs/heads/$branch" >/dev/null 2>&1
}

sync_repo() {
  local name="$1" dir="$2"
  cd "$dir" 2>/dev/null || { log_blocked "missing $name"; return 1; }
  git rev-parse --git-dir >/dev/null 2>&1 && git remote get-url origin >/dev/null 2>&1 \
    || { log_blocked "not-a-synced-clone $name"; return 1; }
  # Only this script writes the marker, so a rebase next to it was left by a crash of this script.
  local marker
  marker=$(git rev-parse --git-path sync-knowledge-rebasing)
  if [ -e "$marker" ]; then
    rebase_in_progress && git rebase --abort
    rm -f "$marker"
  fi
  if rebase_in_progress || git rev-parse -q --verify MERGE_HEAD >/dev/null; then
    log_blocked "operation-in-progress $name"
    return 1
  fi
  # A failed autostash leaves markers in the tree, and git add would mark them resolved.
  if [ -n "$(git ls-files -u)" ]; then
    log_blocked "unmerged-paths $name"
    return 1
  fi
  if [ "$(git symbolic-ref --short -q HEAD)" != "$branch" ]; then
    log_blocked "wrong-branch $name expected=$branch"
    return 1
  fi
  # pull --rebase would flatten a local merge and drop what only it brought in.
  if [ -n "$(git rev-list --merges -1 HEAD --not --remotes=origin 2>/dev/null)" ]; then
    log_blocked "local-merge-commit $name"
    return 1
  fi

  if [ "$mode" = "--pull-only" ]; then
    pull "$name" 5
    return
  fi

  if [ "$name" = "docs" ] && ! docs_ignores_unsafe_paths; then
    log_blocked "docs-gitignore-lacks-node_modules-or-env"
    return 1
  fi
  stage_changes "$name" || { log_blocked "stage-failed $name"; return 1; }
  # gate_staged logs every file that is still blocked again, so a fixed file drops off the log.
  forget_blocked "gate $name"
  gate_staged "$name"
  if ! git diff --cached --quiet; then
    git commit -q -m "sync: $host $(date '+%Y-%m-%d %H:%M')" || { log_blocked "commit-failed $name"; return 1; }
  fi

  local remote_exists=true
  if remote_branch_exists; then
    pull "$name" 120 || return 1
  elif [ "$?" -eq 2 ]; then
    remote_exists=false
  else
    log_blocked "remote-unreachable $name"
    return 1
  fi

  # A commit landing after the scan must not ride along: push exactly the commit that was scanned.
  local head range
  head=$(git rev-parse HEAD)
  if "$remote_exists"; then
    range=("$(git rev-parse FETCH_HEAD)..$head")
  else
    range=("$head" --not --remotes=origin)
  fi

  [ -n "$(git rev-list -1 "${range[@]}")" ] || return 0
  outgoing_is_clean "$name" "${range[@]}" || return 1
  with_timeout 120 git push -q origin "$head:refs/heads/$branch" >/dev/null 2>&1 \
    || { log_blocked "push-failed $name local=$(git rev-parse --short HEAD)"; return 1; }
}

if [ "$mode" = "--gate-staged" ]; then
  cd "$HOME/memories" && gate_staged memories
  exit
fi

acquire_lock || exit 0

status=0
for name in memories docs; do
  if (sync_repo "$name" "$HOME/$name"); then
    [ "$mode" = "--pull-only" ] || forget_blocked "($repo_failure_kinds) $name|docs-gitignore-lacks-node_modules-or-env"
  else
    status=1
  fi
done
exit "$status"
