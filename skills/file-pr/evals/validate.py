#!/usr/bin/env python3
"""Static integrity checks for the file-pr skill."""

import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
SKILL = ROOT / "SKILL.md"
CASES = ROOT / "evals" / "cases.json"


def fail(message: str) -> None:
    print(f"FAIL: {message}")
    raise SystemExit(1)


def main() -> None:
    text = SKILL.read_text()
    frontmatter = re.match(r"\A---\n(.*?)\n---\n", text, re.S)
    if not frontmatter:
        fail("SKILL.md has no valid frontmatter block")

    metadata = frontmatter.group(1)
    required_metadata = (
        r"^name:\s*file-pr\s*$",
        r"^description:\s*Use when the user asks to file, open, create, raise, submit, or \"einen PR machen\"\. File a concise pull request; do not use for push-only work or monitoring an existing PR\.\s*$",
        r"^\s+harness:\s*\[claude, codex, cursor(?:, antigravity)?\]\s*$",
        r"^\s+usage:\s*\[private\]\s*$",
        r"^\s+system:\s*\[mac, linux, windows\]\s*$",
    )
    for pattern in required_metadata:
        if not re.search(pattern, metadata, re.M):
            fail(f"frontmatter lacks /{pattern}/")

    body = text[frontmatter.end() :]
    compact_body = re.sub(r"\s+", " ", body)
    required_behavior = (
        "check whether a PR for this branch already exists",
        "Review the diff locally against the intended base branch",
        "Look at recently merged PRs and Git history for examples",
        "cut websocket frame size by 70%+ with gzipping",
        "based on the user's original prompt",
        "Do not lead with an implementation inventory",
        "Never guess a model slug",
        "Open a real PR rather than a draft",
        "continue with the Babysit playbook of the `poteto-mode` skill",
        "report the PR URL and stop",
    )
    for phrase in required_behavior:
        if phrase not in compact_body:
            fail(f"SKILL.md lacks required behavior: {phrase}")

    cases = json.loads(CASES.read_text())
    if cases.get("skill") != "file-pr":
        fail("eval skill name does not match")
    case_list = cases.get("cases", [])
    ids = [case.get("id") for case in case_list]
    if len(ids) != len(set(ids)):
        fail("eval case ids are not unique")

    positives = [case for case in case_list if case.get("should_trigger") is True]
    negatives = [case for case in case_list if case.get("should_trigger") is False]
    if len(positives) < 7 or len(negatives) < 4:
        fail("evals need at least seven positive and four close negative cases")
    if any(not case.get("must_match") for case in case_list):
        fail("every eval case needs an outcome assertion")

    required_cases = {
        "positive-existing-pr",
        "positive-file-and-babysit",
        "positive-explicit-draft-override",
        "negative-push-only",
        "negative-address-comments",
        "negative-babysit-existing",
    }
    if not required_cases.issubset(ids):
        fail("eval matrix does not cover duplicate, composition, draft, and routing boundaries")

    print(
        "PASS: file-pr static integrity "
        f"({len(positives)} positive and {len(negatives)} negative cases)"
    )


if __name__ == "__main__":
    try:
        main()
    except (OSError, json.JSONDecodeError) as error:
        fail(str(error))
