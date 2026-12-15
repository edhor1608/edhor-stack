#!/usr/bin/env python3
# Druckt die Pfade, an denen eine Session gearbeitet hat, aus Codex-, Claude- und Antigravity-Transkripten.
# Der Session-CWD allein bildet Änderungen in anderen Repositories nicht ab.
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
from argv import located

transcript_path, session_cwd = sys.argv[1:]
workdir_pattern = re.compile(r'''(?:"workdir"|workdir)\s*:\s*(["'])(.*?)\1''')
patch_path_pattern = re.compile(r"^\*\*\* (?:Add|Delete|Update) File: (/.*)$", re.MULTILINE)


def emit(path):
    if not path:
        return
    print(path if os.path.isabs(path) else os.path.join(session_cwd, path))


def emit_workdirs(value):
    if isinstance(value, dict):
        emit(value.get("workdir"))
        for nested in value.values():
            emit_workdirs(nested)
    elif isinstance(value, list):
        for nested in value:
            emit_workdirs(nested)


def emit_codex_call(payload):
    for key in ("arguments", "input"):
        raw = payload.get(key)
        if not isinstance(raw, str):
            continue
        try:
            emit_workdirs(json.loads(raw))
        except json.JSONDecodeError:
            pass
        for match in workdir_pattern.finditer(raw):
            emit(match.group(2))
        for match in patch_path_pattern.finditer(raw):
            emit(os.path.dirname(match.group(1)))


WRITE_TOOLS = {"Edit", "MultiEdit", "Write", "NotebookEdit"}
# Antigravity: write_file, replace_file_content, edit_file, create_file, delete_file, apply_patch, ...
ANTIGRAVITY_WRITE_TOOL = re.compile(r"write|replace|edit|create|delete|move|patch")
ANTIGRAVITY_PATH_ARG = re.compile(r"(Path|File)$")


def emit_claude_call(name, tool_input, cwd):
    file_path = tool_input.get("file_path") or tool_input.get("notebook_path")
    if name in WRITE_TOOLS and isinstance(file_path, str):
        emit(os.path.dirname(file_path))
    command = tool_input.get("command")
    if isinstance(command, str):
        for directory, _ in located(command, cwd):
            emit(directory)


def unquoted(value):
    # transcript.jsonl stores string args JSON-encoded; transcript_full.jsonl stores them plain.
    if isinstance(value, str) and len(value) >= 2 and value[0] == value[-1] == '"':
        try:
            decoded = json.loads(value)
        except json.JSONDecodeError:
            return value
        return decoded if isinstance(decoded, str) else value
    return value


def emit_antigravity_call(name, args):
    args = {key: unquoted(value) for key, value in args.items()}
    command = args.get("CommandLine")
    if name == "run_command" and isinstance(command, str):
        for directory, _ in located(command, session_cwd):
            emit(directory)
    if not ANTIGRAVITY_WRITE_TOOL.search(name):
        return
    for key, value in args.items():
        if not isinstance(value, str):
            continue
        if ANTIGRAVITY_PATH_ARG.search(key):
            emit(os.path.dirname(value))
        for match in patch_path_pattern.finditer(value):
            emit(os.path.dirname(match.group(1)))


with open(transcript_path, encoding="utf-8") as transcript:
    for line in transcript:
        try:
            record = json.loads(line)
        except json.JSONDecodeError:
            continue
        if not isinstance(record, dict):
            continue

        tool_calls = record.get("tool_calls")
        for call in tool_calls if isinstance(tool_calls, list) else []:
            if isinstance(call, dict) and isinstance(call.get("name"), str) and isinstance(call.get("args"), dict):
                emit_antigravity_call(call["name"], call["args"])

        payload = record.get("payload", {})
        if record.get("type") == "response_item" and payload.get("type") in {"custom_tool_call", "function_call"}:
            emit_codex_call(payload)
            continue

        content = record.get("message", {}).get("content") if record.get("type") == "assistant" else None
        for block in content if isinstance(content, list) else []:
            if isinstance(block, dict) and block.get("type") == "tool_use" and isinstance(block.get("input"), dict):
                emit_claude_call(block.get("name"), block["input"], record.get("cwd") or session_cwd)
