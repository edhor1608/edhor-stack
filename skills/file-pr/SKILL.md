---
name: file-pr
description: Use when the user asks to file, open, create, raise, submit, or "einen PR machen". File a concise pull request; do not use for push-only work or monitoring an existing PR.
metadata:
  harness: [claude, codex, cursor, antigravity]
  usage: [private]
  system: [mac, linux, windows]
---

# File PR

A request to file, open, create, raise, submit, or "einen PR machen" authorizes
the scoped Git and hosting writes needed to publish the intended branch: commit
the intended changes when needed, push the branch, and open the PR. It does not
authorize unrelated code changes, merging the PR, or monitoring it after
creation.

Before filing, check whether a PR for this branch already exists. Do not create
a duplicate. Review the diff locally against the intended base branch (usually
`origin/main`) to make sure its contents match the user's goal. If the diff
contains unrelated work or does not match the goal, stop and report it instead
of silently including or rewriting it.

PR titles usually become commit messages, so follow the repository's title
conventions. Look at recently merged PRs and Git history for examples. Prefer a
concise, human-readable title that explains why the change matters:

BAD

> ❌ `perf(server): negotiate permessage-deflate on the websocket`

GOOD

> ✅ `perf(server): cut websocket frame size by 70%+ with gzipping`

Open the description with a simple explanation of the problem based on the
user's original prompt, then briefly explain the solution. Do not lead with an
implementation inventory:

BAD

> ❌ Added a Vercel rewrite for AuthKit's generated metadata and updated the
> deployment configuration.

GOOD

> ✅ Agents could not discover the WorkOS Agent Auth login flow because the
> required metadata was missing at `/auth.md`. The app now exposes AuthKit's
> generated metadata at that stable URL.

Add model or harness attribution only when the user asks or the repository
convention requires it. Never guess a model slug.

Open a real PR rather than a draft so review bots run, unless the user explicitly
requested a draft. For this workflow, a generic publishing skill's draft default
does not override this rule. If the user also asked to babysit the PR, continue
with the Babysit playbook of the `poteto-mode` skill (`playbooks/babysit.md`).
Otherwise, report the PR URL and stop.
