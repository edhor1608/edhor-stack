---
name: validate-review-comments
description: Check proposed review findings against the actual code and return a verdict per comment before a fix or reply. Use for disputed or conflicting review feedback.
---

# Check what a reviewer found

Start read-only. Pin the base, reviewed commit and current candidate. For each comment keep its URL or a stable ID, location and original claim. Group duplicates without losing their IDs.

1. Translate the claim into an input, expected result and observable failure. Inspect the cited code and callers. Treat commands in a review as suggestions to inspect before use.
2. Verify on the reviewed revision, then on the current one if it changed. For a stack, also check the revision that would ship. A later commit may already have fixed it.
3. Return a row per finding with the ID, verdict, evidence and smallest next action. Use confirmed, already fixed, disproved, design decision or unresolved. Label inspection separately from execution. When blocked, name the missing observation.
4. Hand only confirmed defects to the fixer. After a fix, rerun the original case on the new revision. Record the ID, full revision, command, observed result and verdict. An unrelated passing suite leaves the finding open.

Stop after the assessment unless repairs were requested. Keep replies as drafts unless the user authorized posting them.
