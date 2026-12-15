---
name: memory
description: "Per-repo working memory in ~/memories/memory/<repo>/ (preferences, feedback rules, project context), shared across harnesses. READ its MEMORY.md before non-trivial repo work. CAPTURE on user feedback or corrections, durable non-derivable context, or /memory."
argument-hint: "the fact to store, or nothing to just load the repo's memory"
metadata:
  harness: [claude, codex, cursor, antigravity]
  usage: [private, work]
  system: [mac, linux, windows]
---

# Shared memory

Per-repo working memory: user preferences, explicit feedback rules, and durable project context. Location: `~/memories/memory/<repo>/`, one file per fact, plus a `MEMORY.md` index (one line per entry). Shared across Claude Code, Codex, Cursor, and Antigravity: one store, no per-tool copies. A memory written by one agent is read by the others.

## Use

Before non-trivial work in a repo, read the index and follow entries relevant to the task:

```bash
cat ~/memories/memory/_global/MEMORY.md # rules that apply in every repo
cat ~/memories/memory/<repo>/MEMORY.md   # repo = repository dir name, e.g. my-app
```

Entries of type `feedback` are working rules the user has explicitly given; follow them like instructions. An entry reflects what was true when written; if it names files or flags, verify they still exist.

## Capture

Bar: durable facts that are NOT derivable from the repo (code, git history, `CLAUDE.md`/`AGENTS.md`) and will matter beyond this session. Feedback and corrections from the user always qualify. Prefer updating an existing entry over creating a near-duplicate; delete entries that turn out wrong.

Rules that apply across repos go to `~/memories/memory/_global/`.

One file per fact, `<short-kebab-slug>.md`:

```markdown
---
name: <short-kebab-slug>
description: <one-line summary used to decide relevance>
metadata:
  type: user | feedback | project | reference
---

<the fact; for feedback/project add **Why:** and **How to apply:** lines.>
```

A `project` entry whose state moves opens with one `**Current state (<date>):**` paragraph: current heads, what is open, where the details live. Replace that paragraph on every update, never append a new one; older states go below it under `**History:**`. An entry that only works around a rule elsewhere (a hook, a lint rule) gets deleted when that rule is fixed.

`MEMORY.md` is loaded into every agent, so its line is a pointer and the hook, not a status report: name the topic and where the details live. Update it in the same edit as the entry. Then add or update the one-line pointer in `MEMORY.md` (`- [Title](file.md) - hook`) and commit:

```bash
git -C ~/memories add -A memory && git -C ~/memories commit -m "memory: <slug>"
```

Commit every memory change so the user can review updates via `git -C ~/memories log -p`.
