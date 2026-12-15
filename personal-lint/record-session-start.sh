#!/bin/bash
# Prompt-Hook (Cursor beforeSubmitPrompt, Codex UserPromptSubmit, Antigravity SessionStart):
# merkt sich pro Konversation den Zeitpunkt des ersten Prompts. Der Stop-Hook nimmt damit
# HEAD@{<start>} als Lint-Baseline und sieht auch committete Änderungen.
payload=$(cat)
session_id=$(printf '%s' "$payload" | jq -r '.conversation_id // .session_id // .conversationId // empty')
[ -n "$session_id" ] || exit 0

state_dir=${XDG_STATE_HOME:-$HOME/.local/state}/personal-lint
mkdir -p "$state_dir"
[ -f "$state_dir/$session_id.start" ] || date +%s > "$state_dir/$session_id.start"
find "$state_dir" -type f -mtime +30 -delete 2>/dev/null

# Antigravity parst die Ausgabe strikt und kennt "continue" nicht
if [ "$(printf '%s' "$payload" | jq 'has("hookEventName")')" = true ]; then
  printf '{}\n'
else
  printf '{"continue": true}\n'
fi
exit 0
