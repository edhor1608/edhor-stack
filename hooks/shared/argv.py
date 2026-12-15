#!/usr/bin/env python3
from __future__ import annotations
import json
import os
import re
import shlex
import sys

HEREDOC = re.compile(r"<<-?\s*(['\"]?)([A-Za-z_][A-Za-z0-9_]*)\1")
TIMEOUT_VALUE_OPTIONS = {"-s", "--signal", "-k", "--kill-after"}
WRAPPERS = {"env", "command", "nohup", "time", "sudo", "exec", "fnm", "xargs", "do", "then", "else", "if", "elif", "while", "until", "!", "{"}


def strip_heredocs(command: str) -> str:
    lines = command.split("\n")
    kept = []
    delimiter = None
    for line in lines:
        if delimiter is not None:
            if line.strip() == delimiter:
                delimiter = None
            continue
        kept.append(line)
        match = HEREDOC.search(line)
        if match:
            delimiter = match.group(2)
    return "\n".join(kept)


def segments(command: str) -> list[list[str]]:
    lexer = shlex.shlex(strip_heredocs(command).replace("\n", ";"), posix=True, punctuation_chars=";&|()")
    lexer.whitespace_split = True
    result: list[list[str]] = [[]]
    try:
        for token in lexer:
            if set(token) <= set(";&|()"):
                result.append([])
            else:
                result[-1].append(token)
    except ValueError:
        return []
    return [segment for segment in result if segment]


def program(segment: list[str], name: str) -> list[str] | None:
    awaiting_duration = skip_value = False
    for index, token in enumerate(segment):
        base = token.rsplit("/", 1)[-1]
        if base == name:
            return segment[index:]
        if skip_value:
            skip_value = False
            continue
        if awaiting_duration and token in TIMEOUT_VALUE_OPTIONS:
            skip_value = True
            continue
        if awaiting_duration and not token.startswith("-"):
            awaiting_duration = False
            continue
        if base == "timeout":
            awaiting_duration = True
            continue
        if "=" in token and not token.startswith("-"):
            continue
        if base in WRAPPERS or token.startswith("-"):
            continue
        return None
    return None


GIT_VALUE_OPTIONS = {"-C", "-c", "--git-dir", "--work-tree", "--namespace", "--exec-path", "--config-env"}


def located(command: str, cwd: str) -> list[tuple[str, list[str]]]:
    result, directory = [], cwd
    for segment in segments(command):
        if segment[0] == "cd" and len(segment) > 1:
            target = os.path.expanduser(segment[1])
            directory = target if target.startswith("/") else os.path.normpath(f"{directory}/{target}")
            continue
        result.append((directory, segment))
    return result


def git_calls(command: str, cwd: str) -> list[tuple[str, str, list[str]]]:
    calls = []
    for location, segment in located(command, cwd):
        argv = program(segment, "git")
        if not argv:
            continue
        directory, index = location, 1
        while index < len(argv) and argv[index].startswith("-"):
            if argv[index] == "-C" and index + 1 < len(argv):
                directory = argv[index + 1] if argv[index + 1].startswith("/") else f"{directory}/{argv[index + 1]}"
            index += 2 if argv[index] in GIT_VALUE_OPTIONS else 1
        if index < len(argv):
            calls.append((directory, argv[index], argv[index + 1 :]))
    return calls


if __name__ == "__main__":
    name = sys.argv[1]
    command = json.load(sys.stdin).get("tool_input", {}).get("command", "")
    print(json.dumps([argv for argv in (program(s, name) for s in segments(command)) if argv]))
