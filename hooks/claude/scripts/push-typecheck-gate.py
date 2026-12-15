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


def git(directory: str, *args: str) -> str:
    return subprocess.run(["git", "-C", directory, *args], capture_output=True, text=True).stdout.strip()


def has_typecheck_script(manifest_path: str) -> bool:
    try:
        with open(manifest_path, encoding="utf-8") as handle:
            return "typecheck" in json.load(handle).get("scripts", {})
    except (OSError, ValueError):
        return False


def changed_workspaces(directory: str) -> list[str]:
    root = git(directory, "rev-parse", "--show-toplevel")
    if not root or not os.path.exists(f"{root}/pnpm-workspace.yaml") or not os.path.isdir(f"{root}/node_modules"):
        return []
    base = git(directory, "rev-parse", "--verify", "--quiet", "origin/HEAD") or git(directory, "rev-parse", "--verify", "--quiet", "@{upstream}")
    if not base:
        return []
    workspaces = set()
    for path in git(directory, "diff", "--name-only", f"{base}...HEAD").splitlines():
        parts = path.split("/")
        if len(parts) > 2 and parts[0] in ("apps", "packages"):
            workspaces.add(f"{root}/{parts[0]}/{parts[1]}")
    return sorted(w for w in workspaces if has_typecheck_script(f"{w}/package.json"))


try:
    payload = json.load(sys.stdin)
except ValueError:
    sys.exit(0)
if not isinstance(payload, dict) or payload.get("agent_type"):
    sys.exit(0)
command = (payload.get("tool_input") or {}).get("command", "")
if not isinstance(command, str):
    sys.exit(0)
for directory, subcommand, args in git_calls(command, payload.get("cwd") or os.getcwd()):
    if subcommand != "push":
        continue
    if "--no-verify" in args:
        continue
    for workspace in changed_workspaces(directory):
        result = subprocess.run(["pnpm", "--dir", workspace, "typecheck"], capture_output=True, text=True, cwd=workspace)
        if result.returncode != 0:
            tail = "\n".join((result.stdout + result.stderr).strip().splitlines()[-15:])
            reason = (
                f"typecheck failed in {os.path.relpath(workspace, directory)}, push blocked:\n{tail}\n"
                "If the failure demonstrably comes from the base branch (file unchanged on this branch), "
                "push with --no-verify and call out the failure in your report."
            )
            print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": reason}}))
            sys.exit(0)
