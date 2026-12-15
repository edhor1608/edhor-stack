# personal-lint

A deterministic, diff-aware lint layer that runs as a hook across Claude Code, Codex, Cursor, and Antigravity.

Instead of turning every agent turn into a repository-wide lint migration, `session-lint.sh` tracks what changed since session start (working-tree edits plus commits made in the session through Git reflog) and checks only newly introduced or touched lines.

## Four phases

1. **Oxlint + custom AST rules (`check-oxlint.mjs`, `oxlint-plugin.mjs`):** 31 custom rules targeting recurring agent shortcuts (silent catch fallbacks, pass-through wrappers, single-use helpers, unbounded lint disables, unencoded URL path params, Zod partial-update defaults, AI SDK option mistakes, React hook fresh fallbacks) plus vendored generic rules from [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) (MIT, provenance in [anti-slop/UPSTREAM.md](anti-slop/UPSTREAM.md)).
2. **Type-aware TypeScript lint (`check-type-aware.mjs`, `type-aware.oxlintrc.json`):** runs `oxlint --type-aware` with 42 type-aware TypeScript and Promise rules, filtered to changed lines.
3. **Export classification (`check-exports.mjs`):** blocks unused named exports and warns on production exports consumed only by tests (runs when `rg` is installed; skipped cleanly otherwise).
4. **Native mobile and SQL checks (`native-rules.mjs`):** lightweight diff-aware checks for Kotlin/Expo Promise settlement, synchronous OkHttp calls behind Dispatcher limits, unstepped SQLite `PRAGMA` cursors, and unstable `ORDER BY updated_at DESC LIMIT/OFFSET` pagination.

## Hook points by harness

`session-lint.sh` speaks the hook payloads of Claude Code, Codex, Cursor, and Antigravity (`hooks/*/hooks.json`):

- **Stop (all four harnesses):** lints session changes across all touched repositories (including subagent transcripts). Blocks once per finding digest so an intentional exception does not trap the agent in an infinite loop.
- **Pre-commit (`PreToolUse` / `beforeShellExecution` in Claude Code, Codex, Cursor):** blocks `git commit` once per finding digest when working-tree changes fail personal lint.
- **After lint or typecheck (`PostToolUse` / `PostToolUseFailure` in Claude Code and Codex):** injects personal-lint findings as additional context alongside the repo's own linter.

Create an empty `.personal-lint-ignore` file at a repository root to opt out (useful for generated upstream trees).

## Install layout and dependencies

Dependencies: Node 24+, `jq`, `python3`, Git, and optionally `rg` (for Phase 3).

The harness configs under `hooks/*/hooks.json` expect:

- This directory copied or symlinked to `~/.agents/personal-lint` with `npm ci` run inside it.
- `hooks/shared/argv.py` copied or symlinked to `~/.agents/hooks/argv.py` (needed by `session-paths.py` and `bash-intent.py` when running outside a repo checkout).

When running `session-lint.sh` directly from a checkout of `edhor-stack`, it resolves its sibling `lint-files.sh` and `../hooks/shared/argv.py` automatically.

## Run tests

```sh
cd personal-lint
npm ci
npm test
```

`npm test` runs all 31 custom ESLint `RuleTester` suites, all vendored `anti-slop` rule tests, `check-oxlint`, `check-type-aware`, `check-exports`, `native-rules`, and the cross-harness integration suite `session-lint.test.sh`.
