#!/usr/bin/env python3
from __future__ import annotations
import glob
import json
import os
import re
import sys

FINDINGS = os.path.expanduser("~/memories/findings")
try:
    payload = json.load(sys.stdin)
except ValueError:
    sys.exit(0)
if not isinstance(payload, dict) or payload.get("is_interrupt"):
    sys.exit(0)
response = payload.get("tool_response")
error = str(payload.get("error") or (response.get("stderr") if isinstance(response, dict) else response) or "")[:4000]
scored = []
for path in glob.glob(f"{FINDINGS}/*.md"):
    with open(path) as handle:
        symptom = next((line for line in handle if line.startswith("symptom:")), "").replace('\\"', "`")
    fragments = re.findall(r"`([^`]+)`", symptom) + re.findall(r"\"([^\"]+)\"", symptom) + re.findall(r"[„“]([^“”]+)[“”]", symptom)
    parts = [[p.strip().lower() for p in re.split(r"<[^>]+>", q) if p.strip()] for q in fragments]
    quoted = [p for p in parts if p and max(map(len, p)) >= 15 and all(x in error.lower() for x in p)]
    if quoted:
        scored.append((len(quoted), path))
if scored:
    best = [path for _, path in sorted(scored, reverse=True)[:2]]
    context = "Matching findings exist for this failure. Read before diagnosing from scratch: " + ", ".join(best)
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PostToolUseFailure", "additionalContext": context}}))
