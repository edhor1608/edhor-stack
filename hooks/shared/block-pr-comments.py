#!/usr/bin/env python3
from __future__ import annotations
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.realpath(__file__)))
from argv import program, segments

WRITE_FLAGS = {"-f", "-F", "--field", "--raw-field", "--input"}
GRAPHQL_COMMENT = re.compile(r"\b(addComment|addPullRequestReview\w*|submitPullRequestReview)\b")
# T3 Code's PR tools: Claude and Codex name them mcp__<server>__<tool>, Cursor passes the bare tool name
# (its matcher writes MCP:<tool>), Antigravity names eager tools mcp_<server>_<tool> and passes the bare name
# inside call_mcp_tool. A harness may also route deferred tools through a generic tool_call.
T3_PR_WRITE = re.compile(r"^(MCP:)?(mcp__t3[-_]?code__|mcp_t3[-_]?code_)?pull_request_(review|respond)$")
TOOL_CALL = re.compile(r"^(MCP:)?(mcp__t3[-_]?code__|mcp_t3[-_]?code_)?tool_call$")
REASON = "PR comments, reviews, and thread replies require human review before posting. Draft replies instead (include each comment's full URL .../pull/<n>#discussion_r<id> followed by the ready text) and continue with the remaining work."


def writes_comment(argv: list[str], command: str) -> bool:
    group, subcommand = argv[1:2], argv[2:3]
    if group in (["pr"], ["issue"]):
        return subcommand in (["comment"], ["review"])
    if group != ["api"]:
        return False
    if GRAPHQL_COMMENT.search(command):
        return True
    if not any("comments" in a or "reviews" in a for a in argv[2:]):
        return False
    method = next((argv[i + 1] for i, a in enumerate(argv[:-1]) if a in ("-X", "--method")), None)
    method = method or next((a[2:] for a in argv if a.startswith("-X") and len(a) > 2), None)
    method = method or next((a.split("=", 1)[1] for a in argv if a.startswith("--method=")), None)
    if method:
        return method.upper() != "GET"
    return any(a in WRITE_FLAGS or a.split("=", 1)[0] in WRITE_FLAGS for a in argv)


def posts_with_t3_tool(tool_name: object, tool_input: object) -> bool:
    if isinstance(tool_input, str):
        try:
            tool_input = json.loads(tool_input)
        except ValueError:
            tool_input = None
    if isinstance(tool_name, str) and TOOL_CALL.match(tool_name):
        if not isinstance(tool_input, dict):
            return False
        return posts_with_t3_tool(tool_input.get("name"), tool_input.get("arguments", {}))
    if not isinstance(tool_name, str) or not T3_PR_WRITE.match(tool_name):
        return False
    if tool_name.endswith("review"):
        return True
    if tool_input is None:
        return True
    body = tool_input.get("body") if isinstance(tool_input, dict) else None
    return isinstance(body, str) and body.strip() != ""


try:
    payload = json.loads(sys.stdin.read())
except ValueError:
    payload = {}
payload = payload if isinstance(payload, dict) else {}
tool_call = payload.get("toolCall")
if isinstance(tool_call, dict):
    harness = "antigravity"
    raw_args = tool_call.get("args")
    args = raw_args if isinstance(raw_args, dict) else {}
    lazy_mcp = tool_call.get("name") == "call_mcp_tool"
    tool_name = args.get("ToolName") if lazy_mcp else tool_call.get("name")
    source = args.get("Arguments") if lazy_mcp else raw_args
    command = args.get("CommandLine") if tool_call.get("name") == "run_command" else None
else:
    harness = "cursor" if "tool_input" not in payload or payload.get("hook_event_name") == "beforeMCPExecution" else "claude"
    tool_name = payload.get("tool_name")
    source = payload.get("tool_input", payload)
    command = source.get("command") if isinstance(source, dict) else None
command = command if isinstance(command, str) else ""

# Allowing stays silent: Antigravity treats `{}` without a decision as a deny.
if posts_with_t3_tool(tool_name, source) or any(writes_comment(argv, command) for argv in (program(s, "gh") for s in segments(command)) if argv):
    if harness == "antigravity":
        print(json.dumps({"decision": "deny", "reason": REASON}))
    elif harness == "cursor":
        print(json.dumps({"permission": "deny", "user_message": REASON, "agent_message": REASON}))
    else:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": REASON}}))
