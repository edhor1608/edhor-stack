#!/bin/bash
# PostToolUse (Write|Edit): commit memory changes in the shared ~/memories git
# repo so they are reviewable via git log -p. The per-project Claude memory
# dirs are symlinks into ~/memories/memory/<repo>/ (one store, shared with
# Codex and Cursor — those commit their own writes per their memory skill).
set -euo pipefail

file_path=$(jq -r '.tool_input.file_path // empty')
case "$file_path" in
  "${CLAUDE_CONFIG_DIR:-$HOME/.claude}/projects/"*"/memory/"* | "$HOME/memories/memory/"*) ;;
  *) exit 0 ;;
esac

knowledge_sync="$HOME/.agents/hooks/sync-knowledge.sh"

cd "$HOME/memories"
# A background sync may hold the index or be mid-rebase; it stages memory/ itself, so skipping here loses nothing.
# The gate runs here too: a committed secret would block every later push of this repo.
if [ ! -d .git/rebase-merge ] && [ ! -d .git/rebase-apply ]; then
  {
    git add -A memory \
      && { [ ! -x "$knowledge_sync" ] || "$knowledge_sync" --gate-staged; } \
      && {
        git diff --cached --quiet || {
          subject="memory: update"
          git diff --cached --name-only | grep -qF -- "$(basename "$file_path")" && subject="memory: $(basename "$file_path")"
          git commit -q -m "$subject"
        }
      }
  } 2>/dev/null || true
fi

if [ -x "$knowledge_sync" ]; then
  if command -v setsid >/dev/null 2>&1; then
    setsid nohup "$knowledge_sync" >/dev/null 2>&1 </dev/null &
  else
    nohup "$knowledge_sync" >/dev/null 2>&1 </dev/null &
  fi
  disown 2>/dev/null || true
fi
