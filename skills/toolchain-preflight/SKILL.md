---
name: toolchain-preflight
description: Use only for mobile/app tasks, use before the first pnpm or Yarn install, test, build, or Android/iOS tool invocation in a repository or worktree. Do not use for read-only code inspection.
metadata:
  harness: [claude, codex, cursor, antigravity]
  usage: [private, work]
  system: [mac, linux]
---

# Toolchain preflight

Resolve the script relative to this loaded `SKILL.md`, then run it once before the first command that depends on the checkout's toolchain:

```bash
<skill-directory>/scripts/preflight.sh
```

Pass the target checkout when the current directory is elsewhere:

```bash
<skill-directory>/scripts/preflight.sh /path/to/checkout
```

Before native commands, make the relevant environment mandatory:

```bash
<skill-directory>/scripts/preflight.sh --android
<skill-directory>/scripts/preflight.sh --ios
```

The script is read-only. It reads the declared pnpm or Yarn version and checks that Corepack exists, but never executes the package manager. It does not install, activate, repair, or write cache state.

- Exit `0`: continue with the requested install, test, or build.
- Exit `1`: stop before that command. Report the failing check and the printed `NEXT` action. Only perform that action when the current task authorizes it.
- `WARN`: continue, but report that the checkout does not declare enough information to verify that part of the toolchain.
- Native prerequisites are checked only with `--android` or `--ios`, and missing prerequisites then block the command.

Run it again after changing to a different repository or worktree. Do not turn the check into a package install, cache cleanup, or general machine audit.
