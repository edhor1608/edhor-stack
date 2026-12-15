---
name: technical-english
description: "Controlled technical English (ASD-STE100-inspired, Google developer style) for product docs, API references, setup guides, procedures, troubleshooting, release notes, tickets and warnings."
metadata:
  harness: [claude, codex, cursor, antigravity]
  usage: [private, work]
  system: [mac, linux, windows]
---

# Technical English

Write for a global technical reader who needs to act correctly on the first pass. Prefer an accurate, plain instruction over elegant prose.

**Routing:** this register is deliberately voiceless: uniform, predictable, no personality. If the text is published under a personal voice (blog post, newsletter, announcement), use your personal voice skill instead. The two should not mix: personality in API documentation creates ambiguity, while STE flatness in an essay strips voice.

## Choose the operating mode

- **Developer documentation (default):** Follow Google's developer-documentation guidance. Be direct, conversational, and professional.
- **Safety-critical or explicitly STE work:** Apply the clarity rules below, but state that the result is *STE-inspired*, not ASD-STE100 compliant. Formal compliance requires the official current standard, its controlled dictionary, project terminology, and a checker/review process.
- **Product terminology:** Preserve approved product, API, UI, and code terms exactly. Define an unfamiliar term once, then use the same term throughout.

## Core rules

Each rule ships with an avoid/write pair — imitate the pairs, don't just nod at the rules.

1. **Open every document with reader, prerequisite, and outcome.** Not "when not obvious" — always; delete the opener later if it is truly redundant, never skip writing it.
   - Avoid: "This page describes the sync feature."
   - Write: "This page shows backend developers how to enable sync. You need an API key with `sync:write` scope. After setup, the service syncs every 5 minutes."
2. Use US English unless the project specifies otherwise.
3. **Active voice, named actor.**
   - Avoid: "The token is returned after the request has been validated."
   - Write: "The service validates the request and returns a token."
4. **Address the reader as "you"; use imperatives for steps.**
   - Avoid: "The user should now run the migration."
   - Write: "Run the migration."
5. **Present tense for normal behavior.** Future tense only for a genuinely later or asynchronous event.
   - Avoid: "The dialog will show a confirmation."
   - Write: "The dialog shows a confirmation."
6. **One main action or fact per sentence.** Target max ~20 words for instructions, ~25 for description. Split dense conditions into ordered steps.
7. **No synonym rotation — one concept, one term, forever.**
   - Avoid: "Create a workspace. … Your project now contains … Open the environment and…"  (three names for one thing)
   - Write: "Create a workspace. … Your workspace now contains … Open the workspace and…"
8. **One word, one meaning near each other.** If "deploy" means "push to production" in step 2, it cannot mean "copy files" in step 4.
9. **Conditions before the action** when sequence or safety depends on them. Make limits, defaults, permissions, and irreversible effects explicit.
   - Avoid: "Delete the volume if no snapshot exists."
   - Write: "If no snapshot exists, do not delete the volume."
10. Use numbered lists for ordered tasks; bullets only when order does not matter.
11. Keep commands, identifiers, filenames, configuration keys, UI labels, and API elements in code formatting. Format placeholders as `UPPER_SNAKE` or `<angle-brackets>` (pick one per project) and explain each placeholder immediately after first use.
12. **State the verification signal after a procedure**: expected output, changed state, or observable behavior.
    - Avoid: "The setup is now complete."
    - Write: "Run `service status`. The output contains `state: running`."

## Word substitutions

STE's core is a controlled dictionary. This is the working subset — apply it mechanically:

| Avoid | Write |
| --- | --- |
| in order to | to |
| prior to | before |
| carry out, perform | do, run |
| utilize, leverage | use |
| in the event that | if |
| ensure that | make sure that / confirm that |
| it is possible to | you can |
| it should be noted that | (delete) |
| please, simply, just, easily | (delete) |
| seamlessly, effortlessly | (delete, or state the actual behavior) |
| e.g. / i.e. / etc. | for example / that is / name the items or end the list |
| via | through, with |
| once you have Xed | after you X |
| click here (link text) | link text that names the target |

Google-style defaults that come up constantly: **sentence case** for all headings; **"select"** for UI interaction ("click" only when the input method matters); write out numbers zero through nine in prose; no "we" in instructions (the reader acts, not the authors).

## Genres

The core rules apply everywhere; each genre adds its own skeleton.

- **Guide / procedure:** the default the core rules describe. Goal → prerequisites → numbered steps → verification signal.
- **Reference (API, config):** no narrative, no "you can". One entry per element: what it is, type, default, constraints, one example. Fully parallel structure across entries — a reader diffs entries visually.
- **Troubleshooting:** one entry per symptom, in this order: symptom (exact message or observable behavior) → likely cause → corrective action (imperative) → verification. Never merge two causes into one entry.
- **Release note:** one line per change, lead with the user-visible effect, not the implementation. "Sync no longer skips files larger than 2 GB" — not "Refactored the chunking logic". Mark breaking changes first and state the migration action.
- **Ticket / bug report:** problem statement in present tense ("Export fails when…"), exact reproduction steps (numbered, from a clean state), expected vs. actual behavior, environment/version. For task tickets: outcome and acceptance criteria as verifiable statements ("`GET /health` returns 200"), not activities ("investigate the endpoint").

## Safety and troubleshooting

- Put a warning before the risky action. State the consequence and the action to prevent it.
- Never hide destructive behavior behind a euphemism. Say what is deleted, overwritten, restarted, or exposed.
- For errors, state: symptom, likely cause, exact corrective action, and how to verify the fix.
- Do not promise outcomes you cannot establish. Separate documented behavior from assumptions.

## Editing pass

Run `python3 ste-check.py <file>` (next to this file) first — it flags passive voice, future tense, overlong sentences, substitution-table hits, and weak link text deterministically. Its hits are candidates to judge, not automatic bugs (a passive can be correct when the actor is truly unknown).

Then check by hand:

- Can a reader identify who does each action?
- Does every step have one clear result?
- Are names, units, versions, paths, and UI labels consistent and exact — same term for the same concept throughout?
- Does each warning name the consequence and mitigation?
- Can an international reader understand it without local idiom or implied context?
- Does the genre skeleton match (reference entries parallel, troubleshooting entries symptom-first, release notes effect-first)?
- If formal STE compliance was requested, did you explicitly preserve the compliance boundary?

## Compact example

Avoid: "Once you have configured the integration, it should then be possible to seamlessly begin syncing data."

Write: "Configure the integration. Then start a sync. The service displays the sync status in the **Activity** tab."

## Sources

- ASD-STE100 is a controlled language with writing rules and a controlled dictionary. See [About ASD-STE100](https://www.asd-ste100.org/about_STE.html).
- For developer documentation, see Google's [style-guide overview](https://developers.google.com/style/), [active voice](https://developers.google.com/style/voice), [reader person](https://developers.google.com/style/person), [present tense](https://developers.google.com/style/tense), and [global audience](https://developers.google.com/style/translation) guidance.
