# edhor-stack

When an agent tells me a bug is fixed, I have a follow-up question.

> Can you run that test against the old version and show me it fails?

I want that answer to come back with the fix. And if both versions pass, I want to know what we missed.

I used to build more of the orchestration myself in [pi-tools](https://github.com/edhor1608/pi-tools). These days I use Claude Code, Codex, Cursor, and Antigravity through T3 Code. Models and harnesses keep shifting. The part I want to carry between all of them is my engineering setup: operating rules, skills, deterministic diff-aware linting, safety hooks, and reproducible upstream ports.

## What is in this stack

| Layer | Location | What it does |
| --- | --- | --- |
| Operating rules | [AGENTS.template.md](AGENTS.template.md) | Cross-harness working rules: verification loops, read-only questions, done-means-verified, findings, and shared memory. |
| 16 standalone skills | [skills/](skills/) | Reusable workflows for reproduction, mutation testing, diff reading, PR filing (with evals), preflight checks, review validation, findings, friction, memory, catchup, and technical writing. |
| Diff-aware anti-slop lint | [personal-lint/](personal-lint/) | 4-phase Oxlint + 31 custom AST rules + vendored MIT `anti-slop` + type-aware TypeScript lint + export checks + Kotlin/Swift/SQL rules, wired as hooks across all four harnesses. |
| Cross-harness hooks | [hooks/](hooks/) | Hook configs for Claude Code, Codex, Cursor, and Antigravity, a 5,000-token Git pre-commit guard, PR-comment blocking, branch-diff typecheck gates, usage pacing, session-gap catchup, and secret-gated memory sync. |
| T3 Code port of pstack | [pstack/](pstack/) | Reproducible build from Lauren Tan's (poteto) upstream `pstack` (MIT) with T3 Code translations, [council](pstack/additions/skills/council/SKILL.md) cross-family reviews, and the [project](pstack/additions/skills/poteto-mode/playbooks/project.md) playbook. |
| Pinned UI and motion skills | [emil/](emil/) | Reproducible build from Emil Kowalski's [emilkowalski/skills](https://github.com/emilkowalski/skills) (MIT), backing `pstack`'s `ui design` role. |
| 30-second runnable demo | [examples/empty-selection.mjs](examples/empty-selection.mjs) | Zero-dependency Node script showing how green tests miss a real regression until an earlier bug case is replayed. |

## Try it in 30 seconds

Run this from the checkout with Node 24 or newer. It uses no packages, network, or model calls.

```sh
node examples/empty-selection.mjs
```

Someone clears every color in their settings. The next time they open the app, red is back. We fix that. A week later someone builds a preview. What should the next agent know?

| Saved selection | Expected preview | Broken preview |
| --- | --- | --- |
| Blue | blue | blue |
| No saved preference | red | red |
| Explicitly cleared | No colors | red |

Both tests written for the preview pass on the broken version. The input from the earlier bug catches it. The [example](examples/empty-selection.mjs) runs both implementations and checks the exact failure.

## How I work through a change

1. **Reproduce it.** Keep the smallest failing input and what the user saw. With a photo export, a JPEG can have the exact right dimensions and still cut off the wrong edge.
2. **Make the change.** Give the implementer a clear outcome and a boundary for what it can touch. Keep a reference to the original revision.
3. **Catch shortcuts deterministically.** [personal-lint](personal-lint/README.md) runs on session-changed lines at turn end and before commits, while [hooks](hooks/README.md) guard pushes, oversized files, and unapproved PR comments.
4. **Try to break it.** A fresh session checks the candidate. I sometimes ask it to put a plausible bug back into a disposable copy.
5. **Review one commit.** For a change that warrants several reviewers, I use [council](pstack/additions/skills/council/SKILL.md) in T3 Code. Reviewers work independently. I want a reproducer before a new agent starts fixing a finding. If the same issue survives two repairs, the loop stops for an audit.
6. **Leave a useful handoff.** Keep the decision, the reason, and the example that could prove it wrong. I decide what ships.

### What this changed in a real project

In [Passepartout](https://github.com/edhor1608/passepartout/pull/81), I tried 609 mutations with Stryker and another 33 by hand. Eight tests caught nothing the others missed. Meanwhile I could break the center crop of a landscape photo and the suite would still pass.

I replaced six layout examples with checks across 2,023 input sizes, removed two redundant tests, and added integration tests for the bugs that slipped through. On the comparable rerun, the suite caught 420 of 600 mutations, up from 379. It still caught every one it had caught before. The PR only changed tests.

## 16 standalone skills

Copy any single folder from [skills/](skills/) into a directory your agent reads, or install them together with `install.mjs`.

### Verification and debugging

| Skill | When I reach for it | Bundled tooling |
| --- | --- | --- |
| [reproduction](skills/reproduction/SKILL.md) | I can see a UI bug in the app. Reproduce it before changing anything, fix it, and prove the fix. | Verification checklist |
| [mutation-testing](skills/mutation-testing/SKILL.md) | What could break while the tests stay green? Settle test or guard removal with unique kills. | Stryker + hand-mutant workflow |
| [toolchain-preflight](skills/toolchain-preflight/SKILL.md) | Mobile/app repo or worktree before the first install, build, or emulator run. | [preflight.sh](skills/toolchain-preflight/scripts/preflight.sh) + [preflight.test.sh](skills/toolchain-preflight/scripts/preflight.test.sh) |

### Reviews and Git

| Skill | When I reach for it | Bundled tooling |
| --- | --- | --- |
| [validate-review-comments](skills/validate-review-comments/SKILL.md) | Does this review comment still apply to the current commit? | Evidence-first verdict format |
| [diffview](skills/diffview/SKILL.md) | Read or review a large diff outside GitHub's alphabetical file order. | [build.mjs](skills/diffview/build.mjs) (self-contained HTML chapters + anchored findings) |
| [file-pr](skills/file-pr/SKILL.md) | Open a concise, outcome-led pull request without leaking scope into merging or monitoring. | [evals/](skills/file-pr/evals/) (`cases.json`, `run.py`, `validate.py`) |
| [resolving-merge-conflicts](skills/resolving-merge-conflicts/SKILL.md) | Resolve a merge or rebase conflict from primary intent instead of guessing. | Codex sidecar |
| [thermo-nuclear-code-quality-review](skills/thermo-nuclear-code-quality-review/SKILL.md) | Harsh structural review looking for deep simplifications rather than local nits. | Explicit invocation only + Codex sidecar |

### Memory and continuity

| Skill | When I reach for it | Bundled tooling |
| --- | --- | --- |
| [finding](skills/finding/SKILL.md) | Have we seen this error symptom before? Lookup first, capture non-obvious causes once. | Symptom-keyed store conventions |
| [friction](skills/friction/SKILL.md) | What do I keep having to tell the agent halfway through a task? | Friction log + recurrence review |
| [memory](skills/memory/SKILL.md) | Per-repo working memory and explicit user feedback shared across harnesses. | Git-backed `~/memories` layout |
| [catchup](skills/catchup/SKILL.md) | Returning after a break: verify reality (git, PRs, tasks, files) before trusting chat memory. | Pairs with `session-gap-check.sh` |

### Writing and media

| Skill | When I reach for it | Bundled tooling |
| --- | --- | --- |
| [unslop](skills/unslop/SKILL.md) | Cut AI writing tells from replies, PR descriptions, docs, and articles. | Codex sidecar |
| [technical-english](skills/technical-english/SKILL.md) | Controlled, voiceless technical English (ASD-STE100-inspired, Google developer style). | [ste-check.py](skills/technical-english/ste-check.py) |
| [writing-for-agents](skills/writing-for-agents/SKILL.md) | Write skills and `AGENTS.md` files that produce a predictable process every run. | [SKILL-MECHANICS.md](skills/writing-for-agents/SKILL-MECHANICS.md) |
| [watch-video](skills/watch-video/SKILL.md) | Transcribe or visually inspect a recording from YouTube, Loom, Vimeo, or a local file. | `yt-dlp` + `ffmpeg` + `mlx_whisper` pipeline |

### Install standalone skills

Try a temporary directory first.

```sh
git clone https://github.com/edhor1608/edhor-stack.git
cd edhor-stack
node install.mjs "$(mktemp -d)"
```

Pick a subset with `--only`, or target your own skills directory:

```sh
node install.mjs "$HOME/.codex/skills" --only reproduction,mutation-testing,diffview
```

The installer checks for existing names and symlink containment before copying. It leaves the [seven older root folders](#earlier-workflows) alone.

## Diff-aware linting (`personal-lint`)

[personal-lint](personal-lint/README.md) runs as a hook across Claude Code, Codex, Cursor, and Antigravity (`Stop` on all four, pre-commit on Claude Code, Codex, and Cursor, and post-lint context on Claude Code and Codex).

It checks only lines touched during the current session (working-tree edits plus session commits discovered through Git reflog) across four phases:

1. **Oxlint + 31 custom AST rules** targeting recurring agent shortcuts (silent catch fallbacks, single-use wrappers, unbounded lint disables, unencoded URL path segments, Zod partial-update defaults, AI SDK option traps, fresh fallback arrays in React hook deps) plus vendored generic rules from [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) (MIT).
2. **Type-aware TypeScript lint** (`oxlint --type-aware`, 42 rules in `type-aware.oxlintrc.json`), filtered to changed lines.
3. **Export classification** (`check-exports.mjs`): blocks unused named exports and warns on exports imported only by tests.
4. **Native checks** (`native-rules.mjs`): Kotlin/Expo Promise settlement, synchronous OkHttp calls behind Dispatcher limits, unstepped SQLite `PRAGMA` cursors, and unstable `ORDER BY updated_at DESC` pagination.

```sh
cd personal-lint
npm ci
npm test
```

## Cross-harness hooks (`hooks`)

[hooks](hooks/README.md) collects the concrete guardrails that run around the agents:

- **Harness configs** for Claude Code, Codex, Cursor, and Antigravity wired to `personal-lint/session-lint.sh`.
- **5,000-token Git pre-commit guard** (`hooks/git/pre-commit-private`, 28 tests): rejects staged authored files over 20,000 bytes while excluding lockfiles, generated files, binaries, and `.gitattributes` overrides.
- **PR comment blocker** (`hooks/shared/block-pr-comments.py`, 13 tests): optional hook that blocks agents from posting PR comments, reviews, or replies across `gh`, GraphQL/REST APIs, and MCP tools (Claude Code, Codex, Cursor, Antigravity) while keeping reads and thread resolution allowed.
- **Push and session guardrails** (`hooks/claude/scripts/`): blocks subagent pushes and unprotected force pushes (`guard-git-push.py`), typechecks changed `apps/*` and `packages/*` pnpm workspaces before push (`push-typecheck-gate.py`), flags `lint-staged` partial-staging drift (`lint-staged-drift.py`), paces subscription limits (`usage-guard.py`, 18 tests), triggers `/catchup` after multi-day gaps (`session-gap-check.sh`), and checks `~/memories/findings/` on tool failures (`findings-lookup.py`).
- **Shared knowledge sync** (`hooks/shared/sync-knowledge.sh` + Claude wrappers `pull-knowledge.sh` and `sync-shared-memory.sh`): syncs `~/memories` across machines with secret-pattern blocking before push and mkdir locking.

## Pinned upstream builds (`pstack` and `emil`)

Instead of copy-pasting third-party skills into Git history, upstream skill packs are built reproducibly from pinned Git commits, verified with `--check`, and preserve their original MIT licenses (`pstack/LICENSE` ships in this repo; `emil/build.mjs` copies upstream `LICENSE` into each built skill).

### T3 Code port of `pstack`

[Lauren Tan's (poteto) pstack](https://github.com/cursor/plugins/tree/aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb/pstack) is the upstream project (MIT, notice in [pstack/LICENSE](pstack/LICENSE)). My port translates its model selection, delegation, PR watching, and scheduling to T3 Code, builds 60 skills alongside this repo's standalone `skills/unslop`, and adds the [council review loop](pstack/additions/skills/council/SKILL.md) and [project playbook](pstack/additions/skills/poteto-mode/playbooks/project.md). The [edits](pstack/edits.md) show every workflow difference.

```sh
git init -q pstack/plugins
git -C pstack/plugins fetch --depth=1 https://github.com/cursor/plugins.git aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb
node pstack/build.mjs
```

### Emil Kowalski's UI and motion skills

[emil/](emil/README.md) builds seven pinned skills from [emilkowalski/skills](https://github.com/emilkowalski/skills) (MIT), tightening routing descriptions and removing greeting-only blocks so agents act immediately.

```sh
git init -q emil/upstream
git -C emil/upstream fetch --depth=1 https://github.com/emilkowalski/skills.git 2d228630ba1446365f614a108cb8252f1feda202
node emil/build.mjs
```

Install standalone skills together with either or both built packs (`--all` installs all 83 unique skills):

```sh
node install.mjs "$(mktemp -d)" --with-pstack
node install.mjs "$(mktemp -d)" --with-emil
node install.mjs "$(mktemp -d)" --all
```

Review generated instructions before enabling them. Start with `/setup-pstack` inside T3 Code to pick available models. Model calls can cost money, council loops create local commits and worktrees, and some playbooks can push branches or open PRs. Keep posting and merging behind explicit approval.

## Upstream skills I pair this with

In my daily setup I also pull unmodified or lightly wired open-source skills directly from their upstream repositories rather than re-hosting them here:

- [mattpocock/skills](https://github.com/mattpocock/skills) (MIT): `codebase-design`, `diagnosing-bugs`, `improve-codebase-architecture`, `handoff`, `grilling`.
- [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) (MIT): `ponytail`, `ponytail-review`, `ponytail-audit` for strict YAGNI and over-engineering checks.

## Verify everything locally

```sh
node examples/empty-selection.mjs
bash skills/toolchain-preflight/scripts/preflight.test.sh
python3 skills/file-pr/evals/validate.py
python3 -m unittest discover -s hooks/git -p 'test_*.py' -v
python3 -m unittest discover -s hooks/shared -p 'test_*.py' -v
python3 -m unittest discover -s hooks/claude/tests -p 'test_*.py' -v
bash hooks/shared/test_sync_knowledge.sh
(cd personal-lint && npm ci && npm test)
```

## Earlier workflows

My original [overnight PR loop](overnight-pr-loop/SKILL.md), [strict TDD](strict-tdd-delivery/SKILL.md), [PR triage](pr-review-triage/SKILL.md), [project snapshot](project-status-snapshot/SKILL.md), [Obsidian sync](obsidian-project-sync/SKILL.md), [project bootstrap](project-bootstrap-brand-pack/SKILL.md), and [document planning](doc-ingest-to-plan/SKILL.md) remain at their original paths so older links keep working.

I write about how this setup evolves at [edhor.me](https://edhor.me/blog/).
