# Run state

## State file

Keep one file per run under `~/.cache/council/`: in PR mode, `~/.cache/council/<repo>-pr-<number>.md` (independent of base sha so rebases keep the prior ledger); in loop mode, `~/.cache/council/<repo>-<branch-slug>-<branch-hash8>-<base short sha>.md`, where `<branch-slug>` replaces `/` with `-` and `<branch-hash8>` is the first 8 hex characters of SHA-256 of the raw branch name so distinct branches never collide. It sits outside every checkout and outside `/tmp`, where seats keep repros, so no seat reads it. Create it in Frame, update it after every step, and read it first after a compaction or a wake. It holds:

- mode, raw branch name (or PR number), bar, base sha, intent, out of scope, and size budget;
- the round counter, each `R<N>` sha, and its changed lines;
- per round, each seat's `taskId`, `childThreadId`, state, and score, and which seats left the gate;
- the open deadline's `scheduledTaskId`;
- the ledger, per the Verify section;
- in PR mode, each head sha a council review covered, because `pull_request_read` may return no review bodies.

The bar stays out of the file name and out of every commit message.

## Deadline

At spawn, arm a backstop with `schedule_task`: `schedule: { type: "once", runAt: <60 minutes out> }`, `bindToCurrentThread: true`, a new `clientRequestId`, and `prompt: "council <state file name> round <N> deadline: judge the gate"`. Record its `scheduledTaskId`. When the first seat returns, move it with `schedule_task` and that `scheduledTaskId` to a `runAt` as long as that seat ran and at least 20 minutes out. Delete it with `delete_scheduled_task` once every seat is back. When it fires, every seat still out is late, and you judge the round.

## Cleanup

Before the next round spawns:

- `task_cancel` every seat still running;
- `delete_scheduled_task` the round's deadline.

When the run ends for any reason, repeat both steps. Keep the state file for the next council review of the same PR.

For each seat, get its `worktreePath` from `t3_thread_read` and follow [Worktree cleanup](../../poteto-mode/playbooks/worktree-cleanup.md). Require approval for each path. Immediately before removal, confirm the seat has stopped, the checkout still belongs to it, and `HEAD` is its assigned `R<N>` or reviewed head. Require empty output from `git -C <path> status --porcelain --untracked-files=all --ignored`. If any check fails or ownership is uncertain, leave the checkout and report its path. Never force removal.
