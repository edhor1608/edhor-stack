#!/usr/bin/env python3
# Liest einen Hook-Payload (Claude, Codex, Cursor) und druckt pro erkanntem Aufruf
# "commit<TAB>dir" für git commit und "lint<TAB>dir" für jeden Lint- oder Typecheck-Aufruf.
from __future__ import annotations

import json
import os
import re
import sys

for candidate in (
    os.path.join(os.path.dirname(os.path.realpath(__file__)), "..", "hooks", "shared"),
    os.path.expanduser("~/.agents/hooks"),
):
    if os.path.isdir(candidate):
        sys.path.insert(0, candidate)
from argv import WRAPPERS, git_calls, located

SHELLS = {"bash", "sh", "zsh"}
# Programme, bei denen "lint" nur ein Argument ist (Suche, Anzeige, Download), kein Lint-Aufruf
NOT_LINTING = {
    "grep", "rg", "ag", "cat", "bat", "less", "head", "tail", "sed", "awk", "ls", "tree", "find", "fd",
    "echo", "printf", "git", "gh", "jq", "wc", "diff", "stat", "file", "which", "type", "open", "code",
    "vim", "nvim", "nano", "cp", "mv", "rm", "mkdir", "touch", "chmod", "ln", "curl", "wget", "brew",
    "pip", "pip3", "apt", "apt-get", "pacman", "yay",
}
PACKAGE_MANAGERS = {"pnpm", "npm", "yarn", "bun", "bunx", "npx", "pnpx", "deno"}
# Unterbefehle, die Pakete verwalten oder abfragen: "pnpm add -D eslint" lintet nicht
PACKAGE_QUERIES = {
    "add", "i", "install", "remove", "rm", "uninstall", "un", "why", "view", "info", "show", "outdated",
    "update", "up", "upgrade", "ls", "list", "link", "dedupe", "audit",
}
# Optionen, deren Wert ein Paket- oder Verzeichnisname ist: "pnpm --filter eslint-config build"
VALUE_OPTIONS = {"--filter", "-F", "--dir", "-C", "--prefix", "--cwd", "-w", "--workspace"}
# Jeder Linter oder Typechecker, direkt, als Skript oder als Paket-Script: tsc, oxlint, pnpm lint:fix,
# nx run web:lint, ./scripts/lint.sh, golangci-lint, cargo clippy. Config-Dateien wie eslint.config.js
# oder tsconfig.json passen nicht.
LINT_TOKEN = re.compile(
    r"(?:^|[/:])[\w-]*(?:lint|typecheck|type-check|check-types|tsc|tsgo|biome|svelte-check|mypy|pyright|clippy|detekt|ruff)"
    r"[\w-]*(?:\.(?:sh|mjs|cjs|js|ts|py))?(?::[\w:-]*)?$"
)
CHECK_SCRIPT = re.compile(r"^check(?::[\w:-]*)?$")


def program_index(segment: list[str]) -> int | None:
    for index, token in enumerate(segment):
        if token.startswith("-") or token in WRAPPERS or ("=" in token and not token.startswith("=")):
            continue
        return index
    return None


def arguments(segment: list[str]) -> list[str]:
    """Argumente bis zu einem alleinstehenden "--", ohne die Werte von VALUE_OPTIONS."""
    result, skip = [], False
    for token in segment:
        if token == "--":
            break
        if skip:
            skip = False
            continue
        skip = token in VALUE_OPTIONS
        if not token.startswith("-"):
            result.append(token)
    return result


def runs_lint(segment: list[str]) -> bool:
    index = program_index(segment)
    if index is None:
        return False
    program = segment[index].rsplit("/", 1)[-1]
    args = arguments(segment[index + 1 :])
    if program in NOT_LINTING:
        return False
    if program in PACKAGE_MANAGERS and args[:1] and args[0] in PACKAGE_QUERIES:
        return False
    if (program in PACKAGE_MANAGERS or program in {"make", "just"}) and any(CHECK_SCRIPT.match(arg) for arg in args[:2]):
        return True
    return any(LINT_TOKEN.search(token) for token in [segment[index], *args])


def nested_command(segment: list[str]) -> str | None:
    """Der Command-String von "bash -lc '…'" und Verwandten."""
    index = program_index(segment)
    if index is None or segment[index].rsplit("/", 1)[-1] not in SHELLS:
        return None
    rest = segment[index + 1 :]
    for position, token in enumerate(rest[:-1]):
        if token.startswith("-") and not token.startswith("--") and "c" in token:
            return rest[position + 1]
    return None


def intents(command: str, cwd: str, depth: int = 0) -> list[str]:
    found = [f"commit\t{directory}" for directory, subcommand, _ in git_calls(command, cwd) if subcommand == "commit"]
    for directory, segment in located(command, cwd):
        inner = nested_command(segment)
        if inner is not None and depth < 3:
            found += intents(inner, directory, depth + 1)
        elif runs_lint(segment):
            found.append(f"lint\t{directory}")
    return found


payload = json.load(sys.stdin)
tool_input = payload.get("tool_input") if isinstance(payload.get("tool_input"), dict) else {}
command = tool_input.get("command") or payload.get("command") or ""
cwd = payload.get("cwd") or os.getcwd()
# Codex führt Commands in tool_input.workdir aus, das cwd des Payloads ist die Session-Wurzel
workdir = tool_input.get("workdir")
if isinstance(workdir, str) and workdir:
    cwd = os.path.normpath(os.path.join(cwd, workdir))

print("\n".join(dict.fromkeys(intents(command, cwd))))
