#!/usr/bin/env python3
from __future__ import annotations
import json
import os
import subprocess
import sys

for candidate in (
    os.path.join(os.path.dirname(os.path.realpath(__file__)), "..", "..", "shared"),
    os.path.expanduser("~/.agents/hooks"),
):
    if os.path.isdir(candidate):
        sys.path.insert(0, candidate)
from argv import located, program


def git(directory: str, *args: str) -> str:
    return subprocess.run(["git", "-C", directory, *args], capture_output=True, text=True).stdout


def drifted(directory: str, committed: bool) -> list[str]:
    status = [(line[:2], line[3:]) for line in git(directory, "status", "--porcelain").splitlines()]
    if not committed:
        return [path for code, path in status if code[0] not in " ?" and code[1] not in " ?"]
    in_commit = set(git(directory, "show", "--name-only", "--format=", "HEAD").splitlines())
    return [path for code, path in status if code[1] == "M" and path in in_commit]


try:
    payload = json.load(sys.stdin)
except ValueError:
    sys.exit(0)
if not isinstance(payload, dict):
    sys.exit(0)
command = (payload.get("tool_input") or {}).get("command", "")
if not isinstance(command, str):
    sys.exit(0)
for directory, segment in located(command, payload.get("cwd") or os.getcwd()):
    commit = program(segment, "git")
    committed = bool(commit and "commit" in commit)
    if "lint-staged" not in segment and not committed:
        continue
    paths = drifted(directory, committed)
    if paths:
        context = "These files were only partially staged; lint-staged reformatted and restored the unstaged hunks. Re-read them before editing again to verify the unstaged changes are still intact: " + ", ".join(paths)
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": context}}))
    break
