#!/bin/bash
# SessionStart: pull ~/memories and ~/docs. The sync's own output would reach the model, so it stays silent and never fails.
# Only a blocked sync surfaces, as a short notice in the hook's additional context.
"$HOME/.agents/hooks/sync-knowledge.sh" --pull-only >/dev/null 2>&1

branch="${SYNC_BRANCH:-main}"
blocked_log="$HOME/memories/sync-blocked.log"

# Prints a clause when the clone is stuck in a state the sync cannot move past on its own.
stuck_clause() {
  local name="$1" counts ahead behind
  cd "$HOME/$name" 2>/dev/null || return 0
  git rev-parse --git-dir >/dev/null 2>&1 || return 0
  if [ -d "$(git rev-parse --git-path rebase-merge)" ] || [ -d "$(git rev-parse --git-path rebase-apply)" ]; then
    printf '%s is mid-rebase' "$name"
    return 0
  fi
  counts=$(git rev-list --left-right --count "HEAD...origin/$branch" 2>/dev/null) || return 0
  read -r ahead behind <<<"$counts"
  if [ "${ahead:-0}" -gt 0 ] && [ "${behind:-0}" -gt 0 ]; then
    printf '%s diverged from origin/%s and could not pull' "$name" "$branch"
  fi
}

clauses=""
add_clause() {
  [ -n "$1" ] || return 0
  clauses="${clauses:+$clauses; }$1"
}

if [ -s "$blocked_log" ]; then
  count=$(LC_ALL=C grep -ac . "$blocked_log")
  # Kinds only: raw lines carry file names from the synced repo, which must not steer the model.
  kinds=$(LC_ALL=C awk 'NF >= 3 { print $3 }' "$blocked_log" | LC_ALL=C tr -cd 'a-zA-Z0-9_.\n-' | sort -u | head -n 5 | paste -sd, - | sed 's/,/, /g')
  [ "${count:-0}" -gt 0 ] && add_clause "$count unresolved line(s) in ~/memories/sync-blocked.log ($kinds)"
fi
add_clause "$(stuck_clause memories)"
add_clause "$(stuck_clause docs)"

if [ -n "$clauses" ]; then
  jq -nc --arg ctx "Knowledge sync is blocked on this machine, ~/memories or ~/docs may be stale: $clauses. Tell the user." \
    '{hookSpecificOutput:{hookEventName:"SessionStart",additionalContext:$ctx}}'
fi
exit 0
