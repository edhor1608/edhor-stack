---
name: diffview
description: Render a PR or diff as a guided HTML reading with chapters in reading order, prose between hunks, and review findings anchored to lines. Use on /diffview, "diff als seite", "PR aufbereiten", or when the user wants to read or review a diff outside GitHub's alphabetical file view.
metadata:
  harness: [claude, codex, cursor, antigravity]
  usage: [private, work]
  system: [mac, linux, windows]
---

# diffview: a diff as a guided reading

Turn a diff into a local HTML page a reviewer actually wants to read:
chapters in *reading order* (contract → core → consumers → noise), prose
between the hunks, findings anchored to the lines they point at.

## Pipeline

1. **Collect the diff** into a file in a fresh temp directory `<dir>`:
   - PR: `gh pr diff <number> > <dir>/pr.diff`
   - branch/working tree: `git diff <base>...<ref> > <dir>/pr.diff`
   - Strip lockfiles/generated files and list them in `skipped` instead:
     `awk '/^diff --git /{skip = ($3 ~ /<regex on a\/path>/)} !skip' pr.diff > pr.clean.diff`

2. **Analyze.** Read the diff (and surrounding code where needed to judge it).
   Decide:
   - Reading order and chapters: what is the contract/schema, what is the
     core mechanism, what is consumer wiring, what is noise. 2 to 6 chapters.
   - Per file a one-line `note` saying *why it sits at this position*.
   - Findings (bug / question / nit) with file + **new-side line number**
     (the line number in the file after the change). Only lines that appear
     in the diff can be anchored; others attach to the file header.
   - If the user already produced findings earlier in the session, reuse
     them verbatim instead of reviewing again.

3. **Write `<dir>/analysis.json`** (schema below), then build with the
   `build.mjs` that sits next to this SKILL.md (Node, no dependencies):

   ```bash
   mkdir -p ~/diffviews
   node <skill-dir>/build.mjs <dir>/pr.diff <dir>/analysis.json ~/diffviews/<slug>.html
   ```

   The build fails loudly on a broken page script or an unsafe figure; fix
   `analysis.json` and rebuild. Keep the output path stable per diff: comments
   are keyed by the file name.

4. **Show it.** The output is one self-contained HTML file (inline CSS and
   JS, no network). Open it in the browser: `open <file>` on macOS,
   `xdg-open <file>` on Linux, `start <file>` on Windows. Inside T3 Code you can
   also pass the file's content to `html_render` (check it with
   `html_preview` first; limit 512 000 characters) for an inline read. Point
   the user to the browser copy for comments: T3 serves every page as
   `page.html`, so inline pages share one comment store.

## analysis.json schema

```jsonc
{
  "title": "Preserve empty color selection in settings preview", // human title
  "subtitle": "PR #42 · feat(settings): preserve empty color selection · +84 −12",
  "verdict": "1–3 sentences overall judgement. Optional.",
  "chapters": [
    {
      "title": "1 · Contract: distinguish unset vs cleared state",
      "prose": "Plain text. Paragraphs separated by \\n\\n. `backticks` become <code>. No other markdown: *asterisks* etc. render literally.",
      "figure": {                                            // optional per chapter
        "svg": "<svg viewBox=\"0 0 880 200\" role=\"img\" aria-label=\"…\">…</svg>",
        "caption": "One sentence stating the claim the picture makes."
      },
      "files": [
        {
          "path": "src/settings/colors.ts",  // path as in the diff (b-side)
          "note": "One line: why read this here.",
          "hunks": "all"                                     // or [0, 2]: hunk indices within this file
        }
      ]
    }
  ],
  "qa": [
    // Authored answers to reader feedback, rendered as Q&A boxes at the
    // same anchors as findings. Add these when answering a pasted
    // diffview-feedback prompt, so answers live on the page too.
    {"finding": 5, "question": "…", "answer": "…"},          // inside finding box #5
    {"file": "path.ts", "line": 22, "question": "…", "answer": "…"},     // under a new-side line
    {"file": "path.ts", "oldLine": 67, "question": "…", "answer": "…"}   // under a removed line
  ],
  "findings": [
    {
      "id": 1,
      "severity": "bug",            // bug | question | nit
      "file": "src/components/colorPreview.tsx",
      "line": 23,                   // new-side line number
      "title": "Short claim",
      "body": "Full explanation. \\n\\n paragraphs, `code` allowed."
    }
  ],
  "skipped": [{"path": "yarn.lock", "reason": "Lockfile"}]
}
```

Files in the diff that no chapter references are rendered automatically as a
collapsed "Weitere Änderungen" appendix, so chapters carry only the files
that tell the story.

## Figures (chapter diagrams)

A change panorama (per-file add/del bars, computed from the diff) renders
automatically below the TOC. Beyond that, add a hand-authored `figure` to a
chapter when a cold reader would otherwise have to assemble the mechanism
from prose: a data flow across components, a before/after, the one hop a
change adds or removes. Skip it when a sentence says it faster.

SVG rules (enforced by the build's self-check):
- Inline `<svg>` with `viewBox`, native shapes + `<text>`; no `<script>`,
  no `<foreignObject>`, no external refs (only `href="#…"`).
- Theme with `currentColor` for strokes/text; use the page variables
  (`var(--bug)`, `var(--accent)`) for the one element that carries meaning;
  they adapt to dark mode.
- Label the arrows (`writes`, `flacht zu $and`), 11–13px text, align to a
  grid. The caption states the claim; sentences don't belong in the drawing.

## Interactive comments

The page has a built-in comment layer (no server, everything client-side):

- Clicking a **line number** opens a comment editor under that line; each
  finding box has a 💬 button. Comments persist in `localStorage` (keyed by
  the HTML filename), so a rebuild to the same output path keeps them.
- The floating **"Prompt kopieren (n)"** button assembles all comments into
  one prompt (per comment: file + line + quoted code line, or the finding
  title) and copies it to the clipboard.
- The user pastes that prompt into an agent session. When you receive
  one (recognizable by `Feedback zu meiner diffview-Lesung „…"`), treat each
  block as review feedback on the diff you presented: answer questions with
  evidence, challenge or confirm objections, and update `analysis.json` +
  rebuild when the feedback changes a finding or chapter. Rebuilding to the
  same path keeps the user's comments intact.

## Rules

- Prose language = the user's language.
- Chapters tell the *mechanism*, not the file list. A reader who only reads
  the prose must understand what the diff does and why.
- Findings are anchors, not essays: the body carries the argument, the
  title is the claim.
- Never post anything to GitHub. Output is the local HTML file only.
