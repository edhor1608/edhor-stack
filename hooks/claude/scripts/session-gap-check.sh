#!/bin/bash
# UserPromptSubmit hook: detect long idle gaps in a resumed session.
# Reads the hook JSON on stdin, looks at the session transcript (JSONL with
# ISO "timestamp" fields) and, if the previous activity is older than
# GAP_SECONDS, injects re-orientation instructions into the model context.
#
# The just-submitted prompt may already be appended to the transcript before
# this hook runs, so we take the newest timestamp that is at least 60s old —
# that is the end of the previous working stretch, not the current submit.

GAP_SECONDS=$((2 * 24 * 3600))

input=$(cat)
transcript=$(printf '%s' "$input" | jq -r '.transcript_path // empty')
[ -n "$transcript" ] && [ -f "$transcript" ] || exit 0

now=$(date +%s)

last=$(jq -rs --argjson now "$now" '
  [ .[]
    | .timestamp? // empty
    | sub("\\.[0-9]+"; "")          # fromdateiso8601 chokes on fractional seconds
    | try fromdateiso8601 catch empty
    | select(. < ($now - 60))
  ] | max // empty' "$transcript" 2>/dev/null)

[ -n "$last" ] || exit 0

gap=$(( now - last ))
[ "$gap" -gt "$GAP_SECONDS" ] || exit 0

days=$(( gap / 86400 ))
hours=$(( (gap % 86400) / 3600 ))

context="SESSION-GAP ALERT: The previous activity in this session was ${days} day(s) ${hours}h ago. The user may have lost context for this session. BEFORE addressing the new prompt, invoke the 'catchup' skill and follow it: verify the real current state (git, tasks, files, background agents - do not trust conversation memory alone) and deliver the re-orientation briefing it defines. Then explicitly connect the new prompt to that state - if the prompt ignores or contradicts where the session left off, point that out instead of silently following it."

sysmsg="Session was idle for ${days}d ${hours}h - prepending a re-orientation briefing."

jq -n --arg ctx "$context" --arg msg "$sysmsg" '{
  systemMessage: $msg,
  hookSpecificOutput: {
    hookEventName: "UserPromptSubmit",
    additionalContext: $ctx
  }
}'
