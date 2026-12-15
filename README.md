# edhor-stack

When an agent tells me a bug is fixed, I have a follow-up question.

> Can you run that test against the old version and show me it fails?

I want that answer to come back with the fix. And if both versions pass, I want to know what we missed.

I used to build more of the orchestration myself in [pi-tools](https://github.com/edhor1608/pi-tools). These days I use Claude Code, Codex and Antigravity through T3 Code. I keep changing which model does what. The part I want to carry between them is how I investigate a failure, challenge a fix and decide when to stop.

## Try it in 30 seconds

Run this from the checkout with Node 24 or newer. It uses no packages, network or model calls.

```sh
node examples/empty-selection.mjs
```

Someone clears every color in their settings. The next time they open the app, red is back. We fix that. A week later someone builds a preview. What should the next agent know?

| Saved selection | Expected preview | Broken preview |
| --- | --- | --- |
| Blue | blue | blue |
| No saved preference | red | red |
| Explicitly cleared | No colors | red |

Both tests written for the preview pass on the broken version. The input from the earlier bug catches it. The [example](examples/empty-selection.mjs) runs both implementations and checks the exact failure. It supplies the earlier case explicitly. You can read the whole experiment in one file.

## How I work through a change

1. **Reproduce it.** Keep the smallest failing input and what the user saw. With a photo export, a JPEG can have exactly the right dimensions and still cut off the wrong edge.
2. **Make the change.** Give the implementer a clear outcome and a boundary for what it can touch. Keep a reference to the original revision.
3. **Try to break it.** A fresh session checks the candidate. I sometimes ask it to put a plausible bug back into a disposable copy.
4. **Review one commit.** For a change that warrants several reviewers, I use [council](pstack/additions/skills/council/SKILL.md) in T3 Code. Reviewers work independently. I want a reproducer before a new agent starts fixing a finding. If the same issue survives two repairs, the loop stops for an audit.
5. **Leave a useful handoff.** Keep the decision, the reason and the example that could prove it wrong. If a repair changes the commit, the previous review no longer covers it. I decide what ships.

### What this changed in a real project

In [Passepartout](https://github.com/edhor1608/passepartout/pull/81), I tried 609 mutations with Stryker and another 33 by hand. Eight tests caught nothing the others missed. Meanwhile I could break the center crop of a landscape photo and the suite would still pass.

I replaced six layout examples with checks across 2,023 input sizes, removed two redundant tests and added integration tests for the bugs that slipped through. On the comparable rerun, the suite caught 420 of 600 mutations, up from 379. It still caught every one it had caught before. The PR only changed tests.

## Five skills you can use separately

| Skill | When I reach for it |
| --- | --- |
| [reproduction](reproduction/SKILL.md) | I can see the bug in the app. Can we reproduce it before changing anything? |
| [mutation-testing](mutation-testing/SKILL.md) | What could we break while the tests stay green? |
| [validate-review-comments](validate-review-comments/SKILL.md) | Does this review comment still apply to the current commit? |
| [finding](finding/SKILL.md) | Have we seen this symptom before? How do we check if the cause is the same? |
| [friction](friction/SKILL.md) | What do I keep having to tell the agent halfway through a task? |

Copy one folder into a directory your agent reads, or install the five together. Try a temporary directory first.

```sh
git clone https://github.com/edhor1608/edhor-stack.git
cd edhor-stack
node install.mjs "$(mktemp -d)"
```

For a persistent install, choose your own skills directory, for example `node install.mjs "$HOME/.codex/skills"`. The installer checks for existing names before copying. It leaves the seven older skills in this repository alone. No personal notes, account settings or background sync are required.

Try asking your agent to use `mutation-testing` on a passing test in your project. Ask it to show the smallest change that slips through and stop before editing the project.

## My pstack port for T3 Code

[Lauren Tan's (poteto) pstack](https://github.com/cursor/plugins/tree/aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb/pstack) is the upstream project. My port translates its model selection, delegation, PR watching and scheduling to T3 Code. The [edits](pstack/edits.md) show exactly where the workflows differ. The [council review loop](pstack/additions/skills/council/SKILL.md) and [project playbook](pstack/additions/skills/poteto-mode/playbooks/project.md) are additions.

The build takes a pinned Git snapshot, applies each edit, checks links and writes the generated skills locally. An edit that no longer matches fails the build. The [upstream MIT notice](pstack/LICENSE) ships with the port.

To try the port, use Git, Node 24 or newer and tar on macOS or Linux. Run these commands from the repository root.

```sh
git init -q pstack/plugins
git -C pstack/plugins fetch --depth=1 https://github.com/cursor/plugins.git aa9d1dfec8a1e0a24e6cd71fb4f85d8ce66e75cb
node pstack/build.mjs
node install.mjs "$(mktemp -d)" --with-pstack
```

The installer runs `node pstack/build.mjs --check` against the pinned source before copying anything. The full install includes all five standalone skills. Use a fresh destination instead of an existing pstack install. For a rebuild, move the previous `pstack/skills` output aside first. To run the bundled script checks during a fresh build, add `--test` and install Bun first. The build skips four upstream test files that need additional npm packages.

Review the generated instructions before enabling them. Start with `/setup-pstack` inside T3 Code to select available models. The port needs the T3 tools for delegated runs. Model calls can cost money. A council loop can create local commits and worktrees. Some playbooks can push commits and open PRs. Set your permissions before starting a run. Keep posting and merging behind explicit approval.

## Earlier workflows

My original [overnight PR loop](overnight-pr-loop/SKILL.md), [strict TDD](strict-tdd-delivery/SKILL.md), [PR triage](pr-review-triage/SKILL.md), [project snapshot](project-status-snapshot/SKILL.md), [Obsidian sync](obsidian-project-sync/SKILL.md), [project bootstrap](project-bootstrap-brand-pack/SKILL.md) and [document planning](doc-ingest-to-plan/SKILL.md) still live at their original paths.

I write about changes to this setup at [edhor.me](https://edhor.me/blog/).
