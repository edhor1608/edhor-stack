# Hooks

Cross-harness hook configurations and guardrail scripts for Claude Code, Codex, Cursor, Antigravity, and Git.

## Harness hook configs

- `claude/hooks.json`: wires `personal-lint`, `guard-git-push`, `push-typecheck-gate`, `lint-staged-drift`, `usage-guard`, `session-gap-check`, `findings-lookup`, `log-tool-failure`, `pull-knowledge`, and `sync-shared-memory`.
- `codex/hooks.json`: wires `personal-lint/session-lint.sh` and `record-session-start.sh` across `PreToolUse`, `PostToolUse`, `Stop`, and `UserPromptSubmit`.
- `cursor/hooks.json`: wires `personal-lint` for `beforeSubmitPrompt`, `beforeShellExecution` (`commit`), and `stop`.
- `antigravity/hooks.json`: wires `personal-lint` for `SessionStart` and `Stop`.

## Guardrail scripts

| Script | What it enforces |
| --- | --- |
| `git/pre-commit-private` | Rejects staged authored files larger than 20,000 bytes (~5,000 tokens). Skips lockfiles, generated files, binaries, and `.gitattributes` overrides. See [git/README.md](git/README.md). |
| `shared/block-pr-comments.py` | Optional `PreToolUse` / `beforeShellExecution` / `beforeMCPExecution` hook that blocks agents from posting PR comments, reviews, or thread replies across `gh`, GraphQL/REST API calls, and MCP tools (Claude Code, Codex, Cursor, Antigravity) while keeping reads and thread resolution allowed. |
| `shared/sync-knowledge.sh` + `link-claude-memory.sh` | Syncs shared `~/memories` across machines with secret-pattern blocking before push (optional `SYNC_ALLOWLIST_FILE`), conflict protection, and mkdir locking. |
| `claude/scripts/pull-knowledge.sh` | `SessionStart` wrapper that runs `sync-knowledge.sh --pull-only` silently and surfaces a notice only when sync is blocked or diverged. |
| `claude/scripts/sync-shared-memory.sh` | `PostToolUse` (`Write\|Edit`) hook that commits edits under `~/memories/memory/` after the secret gate and triggers a background sync. |
| `claude/scripts/guard-git-push.py` | Blocks subagents from pushing, blocks unprotected force pushes without `--force-with-lease`, and blocks direct pushes to `main`, `master`, and `develop`. |
| `claude/scripts/push-typecheck-gate.py` | Runs `pnpm typecheck` only on changed `apps/*` and `packages/*` workspaces against `origin/HEAD` (or `@{upstream}`) before allowing `git push`. |
| `claude/scripts/lint-staged-drift.py` | Warns the agent after `git commit` or `lint-staged` when partially staged files were reformatted and restored. |
| `claude/scripts/usage-guard.py` | Checks subscription pace and warns or asks the agent to wrap up before hitting rate limits. |
| `claude/scripts/session-gap-check.sh` | Detects multi-day idle gaps in a resumed transcript and injects a mandatory `/catchup` briefing. |
| `claude/scripts/findings-lookup.py` | Matches failed tool output against `~/memories/findings/` symptoms before the agent diagnoses from scratch. |
| `claude/scripts/log-tool-failure.sh` | Appends failed tool calls to `~/memories/tool-failures.jsonl` so recurring workflow friction becomes visible. |

## Install layout and dependencies

Dependencies: `python3`, `jq`, Git, and Bash.

The hook configs assume:

- `personal-lint/` installed (or symlinked) at `~/.agents/personal-lint` (with `npm ci` completed).
- `hooks/shared/*` (`argv.py`, `sync-knowledge.sh`, `block-pr-comments.py`) installed at `~/.agents/hooks/`.
- `hooks/claude/scripts/*` installed at `${CLAUDE_CONFIG_DIR:-$HOME/.claude}/hooks/scripts/`.

To enable `block-pr-comments.py`, add it to `PreToolUse` (Claude Code / Antigravity) or `beforeShellExecution` and `beforeMCPExecution` (Cursor) pointing to `python3 "$HOME/.agents/hooks/block-pr-comments.py"`.

## Run tests

```sh
python3 -m unittest discover -s hooks/git -p 'test_*.py' -v
python3 -m unittest discover -s hooks/shared -p 'test_*.py' -v
python3 -m unittest discover -s hooks/claude/tests -p 'test_*.py' -v
bash hooks/shared/test_sync_knowledge.sh
```
