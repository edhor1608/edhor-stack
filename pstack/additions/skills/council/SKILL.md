---
name: council
description: "Score-gated review by one seat per model family, looped with a fresh fixer until every seat scores at or above a bar. Use for \"council\", \"council 9.5\", \"review to a bar\", a review before a PR is ready, or \"council review\" of an open PR (one pass, posted as one PR review or drafted)."
disable-model-invocation: true
---

# Council

Seats from different model families each score a change from 1 to 10 and list findings with evidence. You verify every finding, a fresh fixer applies only the verified ones, and the seats re-review the new diff. The loop ends when every seat clears the bar, or when a cap or a tap-out stops it. Before spawning anything, open a todolist: Frame, Seats, Round, Verify, Gate, Fix, Output for the loop, or the steps of [references/pr-review.md](references/pr-review.md) for `council review`.

## Authorization

Stay within the task's permissions. For a read-only review, keep findings in the reply and skip repairs, commits and PR writes. Before a loop, confirm that edits and local commits are authorized. Preserve unrelated work. These limits apply to every delegate and take precedence over the playbooks.

## Frame

1. **Mode.** `council` or `council <bar>` runs the loop. `council review [<PR>]` reviews an open PR once, with no fixer, per [references/pr-review.md](references/pr-review.md), and skips every step marked *loop only*. A playbook that calls council names the mode.
2. **Bar.** The number after `council`, else 9. Keep the bar out of every brief, every PR review, and every `R<N>` commit message, and earlier scores out of every brief and commit message, because seats that know the target inflate their scores.
3. **Scope.** What the user names, else the branch diff from its merge base with the base branch. State the intent and what is out of scope in two sentences, from the user's message, the commits, and the PR description.
4. **State.** Open the state file per [references/run-state.md](references/run-state.md). It holds the ledger and the loop state, so the run survives a compaction.
5. **Clear the known first.** *Loop only.* Fix open review threads, failing checks, and known bugs before round 1, so seats review the updated code. Skip fixes to code the user wants replaced. Run the covering checks and never send code the change breaks. Note a missing or already failing check for the brief.
6. **Commit.** *Loop only.* On trunk, create a branch for the scope first, or stop and say why you cannot. Commit the scope before each round, because each seat reviews one commit in its own worktree. Round N reviews commit `R<N>`. Never push during the loop.
7. **Size.** *Loop only.* Record the changed lines, insertions plus deletions, of `git diff --shortstat <base> R1`. Review may grow them by 25% or 40 lines, whichever is larger, unless the user states a budget.
8. **Subjective bars.** When the bar is taste (design quality, "would the operator accept this"), add anchors or a persona axis per [references/subjective-bars.md](references/subjective-bars.md).

## Seats

Read the `council reviewers` line in `~/.agents/pstack-models.md`, by default `claude-fable-5-2-high`, `claude-opus-5-5-high`, and `gemini-4-neon-xhigh`. Resolve each slug per the Model slugs paragraph of the **poteto-mode** skill's Subagents section. An `inherit-parent` entry is the parent model: read `inheritedModel` from `orchestrator_capabilities` and seat it under that model's family. Then seat one entry per family, with families as Phase A of the **arena** skill defines them, so Fable is its own. When the line repeats a family, keep its first entry. A Claude seat runs at `high` at most, so an `xhigh` Claude entry runs at `high`, and an `inherit-parent` seat on a Claude parent above `high` gets that model at `high` as its `target`. Otherwise an `inherit-parent` seat omits `target`. If `delegate_task` rejects a slug, use the nearest slug of the same family that `orchestrator_capabilities` lists, else drop the seat. Fewer than two seats is no council: stop and report it. Say which seats changed.

A seat blocks the gate unless the user marks it non-blocking. A non-blocking seat still reviews every round.

## Round

1. From round 2 on, clean up the previous round per [references/run-state.md](references/run-state.md) first. Spawn every seat in one message with `delegate_task`, `role: "review"`, `mode: "async"`, `isolation: "worktree"` (it starts at `R<N>` and runs its repros there), a new `clientRequestId`, and the brief from [references/seat-brief.md](references/seat-brief.md). Under **poteto-mode**, each task opens with the kickoff line from that skill's Non-negotiables. Record each `taskId`, arm the deadline per [references/run-state.md](references/run-state.md), and end the turn.
2. When the first seat returns, move the deadline. A seat still running at the deadline is late: it does not block this round.
3. A late or non-blocking seat's result is feedback: verify its findings against the current code and record no score for it.
4. A seat that errors or returns an empty or unspecific report has failed. Record `no score` with the reason, never read it as approval, and retry it once with a fresh task in the same round. A seat that hits a usage limit gets no immediate retry. A seat whose retry failed, or that hit a usage limit, leaves the gate for the rest of the run, and the output says so. With fewer than two seats left that can score, stop: the verdict is no council, with no fix and no audit.

## Verify

Verify each seat's findings the moment it returns, while the others still run, by rerunning its command or reading its cited path. A finding counts only when its evidence holds, per the **interrogate** skill: drop one without evidence or whose evidence does not reproduce. Merge findings that share a root cause. Re-judge each severity yourself: another path, a rare case, a small cost, or a bare request for a test is a nit, whatever its label.

Keep the ledger in the state file. One row per finding: a stable id (`C1`, `C2`, never reused), the round that raised it, the seats that raised it, severity, evidence, and outcome (`fix`, `disproved: <evidence>`, `declined: <reason>`, `resolved in R<N>`, `still open`, `dropped: unchanged code`). A finding raised again in new words keeps its old id. From round 2 on, a new finding on code the round's diff did not touch is `dropped: unchanged code`, because an earlier pass covered that code. A verified blocker is the exception: record and fix it.

Mark a row `fix` when it is a verified blocker or should. Mark a nit `fix` only when its fix shrinks the diff or makes it clearer. Decline the rest in one line each and list them as follow-ups. Never change code only to raise a score.

## Gate

*Loop only.* Judge the round once every blocking seat is back or the deadline passed. It passes when every blocking seat still in the gate and not late scored at or above the bar (and cleared the persona bar when a persona axis was requested) on the same `R<N>`, at least two seats scored, and no `fix` row is open. Scores from different rounds never combine. When fewer than two seats scored this round and no `fix` row is open, stop: the verdict is no council, with no fix and no audit. A pass ends the loop. Otherwise, when rounds remain, fix.

## Fix

*Loop only.* Spawn a fresh fixer with `delegate_task`, `role: "implementation"`, the shared checkout, and the target from the `feature, refactoring` line, by default `claude-opus-5-5-xhigh`. Gemini never fixes, because it applies every point it hears: for a `gemini-*` slug, or an `inherit-parent` line whose `inheritedModel` is Gemini, use the default. Under **poteto-mode**, the fixer also carries the `poteto-agent` persona per the Subagents section. Its task carries the intent, the scope, the size budget, and the open `fix` rows but no declined or dropped row, plus these rules:

- Make the smallest fix per row.
- Delete or narrow before adding a lock, cache, helper, or option.
- Prove each fix with a run. A throwaway test that fails before and passes after is proof. Delete it before the commit unless it guards a regression class worth a permanent test.
- Run the covering checks.
- Commit on the branch, with no bar or score in the message, and report the sha.

Read the fixer's diff. Revert any change no row asked for. Run `git diff --shortstat <base> HEAD`. Over the size budget, cut before the next round: revert changes that serve declined rows, fold or delete tests and helpers that review added, then decline the lowest-severity `should` and `nit` rows and revert their changes. A blocker is never declined for size. Rerun the covering checks. If you reverted or cut changes, commit the result as `R<N+1>`; otherwise label the fixer's reported sha from the step above as `R<N+1>`. Then start the next round.

## Caps and tap-out

*Loop only.*

- **Rounds.** 3 by default. 5 only while a verified blocker or should on security, permissions, auth, or data loss stays open. A number the user gives wins. Rounds running out is not a pass.
- **Tap-out.** Stop the loop when any of these holds:
  - rounds run out without a pass;
  - a round misses the bar with no `fix` row open, so the low score rests on findings that did not hold and another round only chases the score;
  - an id is still open after two fix rounds;
  - a disproved or declined id returns twice;
  - the diff is over budget after a cut, or only blockers are left to cut.
- **Audit.** On a tap-out, spawn one fresh audit with `delegate_task`, `role: "review"`, and `claude-fable-5-2-high`, per the Fable exception in the **poteto-mode** skill's Subagents section, which also names its fallback. Its task carries the intent, the base and head, the ledger, the score history, and the size history, says not to edit files, and asks two questions: is this good enough to merge as it stands, and what is the one next step. Start no round after it. Its answer goes into the output. No council gets no audit.

## Output

Clean up the run per [references/run-state.md](references/run-state.md) first.

- **Verdict.** `pass at R<N>`, `tap-out: <reason>` with the audit's answer, or `no council: <reason>`.
- **Scores.** One row per seat, one column per round, each cell `<n>/10`, `late`, or `no score: <reason>`. Never invent a score.
- **Ledger.** Every row with its outcome. Declined rows are the follow-ups.
- **Size.** Changed lines at `R1` and at the final head.
- **PR line.** `Council: <pass|tap-out>, <rounds> rounds, scores <seat>=<n> <seat>=<n> <seat>=<n>`, from the final round, with `<seat>` the slug without its effort and `no score` for a seat that gave none. Omit the PR line on a `no council` verdict. Pushing is the caller's step. Once an open PR's head is the final head, put the line in its `## Verification` and the score table in a PR comment, per Posting. With no PR yet, the **Opening a PR** playbook puts the line in the body.

## Posting

Post a PR review or comment only when the user has authorized posting and the repository and global instructions permit it. The same applies to editing a PR body. Otherwise post nothing: end the reply with the drafts as one Markdown list, each item a `file:line` (or `PR` for a top-level comment) and the finished text under it. Edit a PR body with `pull_request_update` only on the user's own PR, from a body read with `pull_request_read` just before, replacing an earlier `Council:` line.
