---
name: mutation-testing
description: Test whether a suite would detect a realistic regression. Use for hand mutations, Stryker runs, surviving mutants or evidence before removing a test.
---

# Which bug would still pass?

Start with one behavior and the test supposed to protect it. Record the baseline revision, command, input and output. Get a passing baseline before attributing any failures to a mutation.

## Try one plausible mistake

Work on a disposable copy of the exact candidate. Keep the user's checkout untouched. Change one decision at a time. For example, replace a missing-value check with a length check. The two versions agree for a missing preference and an ordinary selection. They disagree for an intentional empty list.

Run the original checks unchanged. If a mutant survives, establish whether a user could observe a difference. When the task allows edits, add the smallest check that distinguishes the versions. Run it against both. Report the differing output and the test that caught it.

## When there are many tests

Use the project's existing mutation runner, narrow the files to the changed behavior and save a separate report per run. With Stryker, enable `disableBail` for attribution so the first failure does not hide other tests that would also fail. For Vitest, account for tests that reach code through a server or dependency injection when choosing related tests.

- Separate a missed behavior from an equivalent change, missing coverage, a timeout and a runner failure.
- Count a unique detection only when exactly one test caught a valid change and the runner collected all failures. Check whether a type checker would reject it first.
- Zero unique detections alone cannot justify deleting a test. Two overlapping tests might be the only protection left. Rerun the proposed reduced suite against the same mutants before recommending removal.

Return the concrete mistake, baseline, mutated result and what the evidence changed. Keep generated files in the disposable workspace. Remove only files you created.
