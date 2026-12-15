---
name: catchup
description: Re-orient the user in a session after a break. Pull fresh state from reality (git, PRs, delegated tasks, files, memory) instead of trusting conversation memory, then deliver a compact re-orientation briefing. Use when the user asks "where were we", "catch me up", invokes /catchup, returns after a gap, or a session-gap hook requests it.
metadata:
  harness: [claude, codex, cursor, antigravity]
  usage: [private, work]
  system: [mac, linux, windows]
---

# Catchup

The user is returning to a session after a break and may have lost context. Rebuild the real, current picture from live state and hand it over in a compact form that gets them back into the work quickly.

## Rule zero: reality over session memory

Conversation history describes the past, not the present. Days may have passed, and other sessions, agents, or people may have changed things. Re-verify every claim in the briefing against current state. When conversation memory and reality disagree, reality wins, and the briefing says so explicitly ("earlier in this session X was planned, but it is not in the repo").

## Step 1: pull fresh state

Run whichever of these apply to what the session touched, in parallel, before writing anything:

- **Git.** In the working directory and every repo or worktree this session worked in: `git status`, `git log --oneline -15 --all --since="2 weeks ago"`, current branch, uncommitted and unpushed work.
- **Delegated work.** Every task, subagent, child thread, or scheduled task this session started: its current status and result.
- **Remote.** For PRs, CI, or deploys: `gh pr list`, `gh pr view`, `gh pr checks`. What merged, what is red, what is waiting on whom.
- **Files.** Recently modified files in the project (`ls -lt`, or `fd --changed-within 14d`). Verify that every artifact the session claims to have produced exists.
- **Memory and findings.** `~/memories/memory/<repo>/MEMORY.md` and `~/memories/findings/` for entries on this session's topic. Decisions or gotchas may be recorded there.
- **Outside changes.** Anything in the state that this session did not do, such as foreign commits or touched branches. Name it as an outside change.

Step 1 is done when every applicable source has a fresh answer. Report this phase as one short status line.

## Step 2: deliver the briefing

Use this compact, scannable structure with bold anchors:

1. **Goal.** One sentence: what this session is about.
2. **Verified state.** What was actually done and where things stand from Step 1. Flag everything that changed since ("meanwhile X happened").
3. **Open threads.** Unfinished steps, pending decisions, blocked items, each with who or what it waits on.
4. **Next step.** Exactly one concrete next step so re-entry is immediate. When a real fork exists, give the recommended path and offer the alternative in one trailing sentence.

End with one short, direct question or offer that makes starting easy ("Want me to start with X?").

## Tone

Concrete, direct, no filler. The briefing succeeds when the user is back in the work within one reply. If the user's new prompt contradicts open threads, point that out before acting. A question asks for orientation and is never a go signal.
