#!/usr/bin/env bash
# PostToolUseFailure hook: appends one JSON line per failed tool call.
# Purpose: make recurring failures visible (missing CLI, wrong path, unauthenticated MCP)
# so they can be fixed at the source — install the tool, or adjust CLAUDE.md.
#
# Payload note: the failure text arrives as a top-level "error" string.
# The .tool_response fallbacks below cover tools that report differently.
# Interrupted calls (is_interrupt) are skipped — they are aborts, not real failures.
set -uo pipefail

LOG="$HOME/memories/tool-failures.jsonl"
mkdir -p "$(dirname "$LOG")"

jq -c '
  select(.is_interrupt != true) |
  def clip($n): (if type == "string" then . else tostring end) | .[0:$n];
  def resp: if (.tool_response | type) == "object" then .tool_response else {} end;
  {
    ts:      (now | todateiso8601),
    tool:    .tool_name,
    cwd:     .cwd,
    session: (.session_id // "" | clip(8)),
    agent:   (.agent_type // null),
    input:   ((.tool_input.command? // .tool_input.file_path? // .tool_input.url? // .tool_input // "") | clip(300)),
    error:   ((.error // (resp | .stderr) // (resp | .error) // .tool_response // "") | clip(500))
  }
' >> "$LOG"

exit 0
