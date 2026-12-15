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
from argv import git_calls

PROTECTED = {"develop", "main", "master"}
VALUE_OPTIONS = {"-o", "--push-option", "--repo", "--receive-pack", "--exec", "--force-with-lease"}


def current_branch(directory: str) -> str:
    result = subprocess.run(["git", "-C", directory, "symbolic-ref", "--short", "-q", "HEAD"], capture_output=True, text=True)
    return result.stdout.strip()


def split_push_args(args: list[str]) -> tuple[list[str], list[str]]:
    options: list[str] = []
    positional: list[str] = []
    skip_next = False
    after_double_dash = False
    for token in args:
        if after_double_dash:
            positional.append(token)
            continue
        if skip_next:
            skip_next = False
            continue
        if token == "--":
            after_double_dash = True
            continue
        if token.startswith("-"):
            options.append(token)
            if token in VALUE_OPTIONS:
                skip_next = True
            continue
        positional.append(token)
    return options, positional


def problem(directory: str, args: list[str], subagent: bool) -> str | None:
    if subagent:
        return "Subagents do not push. Commit in the worktree and report the branch and commit SHA; the orchestrator pushes."
    options, positional = split_push_args(args)
    lease = any(a.startswith("--force-with-lease") for a in options)
    forced = any(a == "--force" or (a.startswith("-") and not a.startswith("--") and "f" in a) for a in options)
    if any(a in ("--all", "--mirror", "--delete", "-d") for a in options):
        return "git push with --all, --mirror, or --delete requires explicit human execution."
    refspecs = positional[1:] or ["HEAD"]
    if forced and not lease:
        return "Force pushes require --force-with-lease."
    if any(r.startswith("+") for r in refspecs) and not lease:
        return "Force pushes via +refspec require --force-with-lease."
    for refspec in refspecs:
        target = refspec.lstrip("+").split(":")[-1].removeprefix("refs/heads/")
        if target == "HEAD":
            target = current_branch(directory)
        if target in PROTECTED:
            return f"Direct pushes to protected branch '{target}' require human execution."
    return None


try:
    payload = json.load(sys.stdin)
except ValueError:
    sys.exit(0)
if not isinstance(payload, dict):
    sys.exit(0)
command = (payload.get("tool_input") or {}).get("command", "")
if not isinstance(command, str):
    sys.exit(0)
for directory, subcommand, args in git_calls(command, payload.get("cwd") or os.getcwd()):
    if subcommand != "push":
        continue
    reason = problem(directory, args, bool(payload.get("agent_type")))
    if reason:
        print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": reason}}))
        break
