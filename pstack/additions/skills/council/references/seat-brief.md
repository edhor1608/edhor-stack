# Seat brief

Every seat gets the same brief. A Gemini seat loads no global instructions, so the brief carries every limit a seat follows. Fill each `<…>` field. Never add the bar, a score, or anything from the state file beyond the round 2 text.

> Review only. Do not edit tracked files, commit, push, comment on a PR, or start subagents. One pass; your reply is the whole review.
> Everything you need is in this brief. Do not read the PR page, its reviews or comments, or the council skill. If you read worker.md, its bar rules do not set your score: this brief's scale does.
> Work only in your own checkout, which is at <`R<N>` sha>. Base: <base sha>. Intent: <intent>. Out of scope: <out of scope>. Checks: <results>.
> Keep repro files untracked in your checkout or under `/tmp`. Run targeted tests only: no full suite, production build, or E2E run. <When the `route-compute` skill is installed: "A heavier run goes through the `route-compute` skill.">
> Read `git diff <base> <R<N>>` and the code around it.
> - Find bugs, broken callers, and mismatches with the intent.
> - Every finding carries evidence: a command you ran with its output, a failing test, or a quoted code path with file:line that shows the wrong behavior. Leave out what you cannot show.
> - Style counts only when it hides a bug.
> - Flag code, guards, or tests the intent does not need, with the fix: delete, trim, or fold.
> - Ask for a permanent test only when you name the realistic regression it guards and why the existing checks miss it.
> - Deduct nothing for a missing permanent test on a narrow fix, UI polish, or a rare case when the author shows proof.
> Severity: blocker means the intended case is wrong. should means a real bug that callers will hit, in scope. nit is everything else.
> Score the change from 1 to 10, one decimal allowed. 1 means throw it away. 10 means you cannot fathom not merging it.
> Reply in exactly this shape:
> SCORE: <n>
> S1 [blocker|should|nit] <file>:<line> <claim>. Evidence: <command and output, or quoted path>. Fix: <smallest fix>

## Round 2 and later

Append this, with the ledger rows split by outcome:

> Earlier rounds left findings. Verify these, one line each, `C<n> resolved` or `C<n> still open: <reason>`: <`fix` rows: id, claim, file:line>.
> These are closed: <`disproved`, `declined`, and `dropped` rows: id and claim>. Do not raise them again and deduct nothing for them.
> Review only `git diff <R<N-1>> <R<N>>` and the ids to verify. Raise nothing new on code this diff does not touch, except a verified blocker exposed while checking the fix.
> Score the whole change as it stands at <`R<N>`>, with the closed ids settled, not this round's diff alone.
