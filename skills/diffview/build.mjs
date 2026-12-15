#!/usr/bin/env node
// diffview build: unified diff + analysis.json -> self-contained HTML page.
// Usage: node build.mjs <diff-file> <analysis.json> <out.html>

import {readFileSync, writeFileSync} from "node:fs"
import {compileFunction} from "node:vm"

const [diffPath, analysisPath, outPath] = process.argv.slice(2)

if (!outPath) {
  console.error("usage: build.mjs <diff-file> <analysis.json> <out.html>")
  process.exit(1)
}

const analysis = JSON.parse(readFileSync(analysisPath, "utf8"))

// ---------- diff parsing ----------

const GIT_ESCAPES = Object.freeze({n: "\n", t: "\t", '"': '"', "\\": "\\"})

// git quotes paths with non-ASCII bytes as C strings with octal escapes, e.g. "a/\303\274ber.ts"
function unquoteGitPath(token) {
  if (!token.startsWith('"')) return token

  const bytes = []

  for (let i = 1; i < token.length - 1; i++) {
    if (token[i] !== "\\") {
      bytes.push(...Buffer.from(token[i]))
      continue
    }

    i++

    if (/[0-7]/.test(token[i])) {
      bytes.push(parseInt(token.slice(i, i + 3), 8))
      i += 2
      continue
    }

    bytes.push(...Buffer.from(GIT_ESCAPES[token[i]] ?? token[i]))
  }

  return Buffer.from(bytes).toString("utf8")
}

const withoutPrefix = (path, prefix) => (path.startsWith(prefix) ? path.slice(prefix.length) : path)

function parseDiff(text) {
  const files = new Map() // path -> {oldPath, newPath, hunks: [{header, lines: [{type, old, new, text}]}]}
  let file = null
  let hunk = null
  let oldLine = 0
  let newLine = 0

  for (const raw of text.replace(/\n$/, "").split("\n")) {
    if (raw.startsWith("diff --git ")) {
      const rest = raw.slice("diff --git ".length)
      const tokens = rest.match(/"(?:[^"\\]|\\.)*"|[ab]\/\S*/g)
      const plain = rest.match(/^a\/(.*) b\/(.*)$/)

      const paths = tokens?.length === 2 && tokens.some((token) => token.startsWith('"'))
        ? [withoutPrefix(unquoteGitPath(tokens[0]), "a/"), withoutPrefix(unquoteGitPath(tokens[1]), "b/")]
        : plain && [plain[1], plain[2]]

      hunk = null
      // registered here, not on "+++", so binary files and pure renames (no ---/+++ lines) are kept
      file = paths ? {oldPath: paths[0], newPath: paths[1], hunks: [], binary: false} : null

      if (file) files.set(file.newPath, file)
      else console.warn(`skipped a file header diffview cannot parse: ${raw}`)

      continue
    }

    if (!file) continue

    const m = raw.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/)

    if (m) {
      oldLine = Number(m[1])
      newLine = Number(m[2])
      hunk = {header: m[3].trim(), lines: []}
      file.hunks.push(hunk)
      continue
    }

    // ---/+++ are headers only before the first hunk; inside one, "--- x" is a removed "-- x" line
    if (!hunk) {
      if (raw.startsWith("--- ")) file.oldPath = withoutPrefix(unquoteGitPath(raw.slice(4)), "a/")
      else if (raw.startsWith("+++ ")) file.newPath = withoutPrefix(unquoteGitPath(raw.slice(4)), "b/")
      else if (raw.startsWith("Binary files")) file.binary = true
      continue
    }

    if (raw.startsWith("+")) hunk.lines.push({type: "add", old: null, new: newLine++, text: raw.slice(1)})
    else if (raw.startsWith("-")) hunk.lines.push({type: "del", old: oldLine++, new: null, text: raw.slice(1)})
    else if (raw.startsWith(" ") || raw === "") hunk.lines.push({type: "ctx", old: oldLine++, new: newLine++, text: raw.slice(1)})
    // "\ No newline at end of file" and other markers: ignore
  }

  return files
}

const diffFiles = parseDiff(readFileSync(diffPath, "utf8"))

// ---------- helpers ----------

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

// escaped text with `code` spans
const rich = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>")

const prose = (s) =>
  String(s ?? "")
    .split(/\n\n+/)
    .filter((p) => p.trim())
    .map((p) => `<p>${rich(p.trim())}</p>`)
    .join("\n")

const SIGN = Object.freeze({add: "+", del: "−", ctx: ""})

const SEV = Object.freeze({
  bug: {label: "Bug", cls: "bug"},
  question: {label: "Frage", cls: "question"},
  nit: {label: "Nit", cls: "nit"},
})

// findings grouped by file, marked as placed once rendered inline
const findings = (analysis.findings ?? []).map((f) => ({...f, placed: false}))

const findingsByFile = new Map()

for (const f of findings) {
  if (!findingsByFile.has(f.file)) findingsByFile.set(f.file, [])
  findingsByFile.get(f.file).push(f)
}

// Q&A entries: authored answers to reader comments, anchored like findings —
// {file, line} / {file, oldLine} for diff lines, {finding: id} for finding boxes.
const qas = (analysis.qa ?? []).map((q, i) => ({...q, idx: i, placed: false}))

const qaByFile = new Map()

const qaByFinding = new Map()

for (const q of qas) {
  const map = q.finding != null ? qaByFinding : qaByFile
  const key = q.finding != null ? q.finding : q.file

  if (!map.has(key)) map.set(key, [])
  map.get(key).push(q)
}

function qaHtml(q) {
  q.placed = true

  return `<div class="qa" id="q${q.idx}">
    <div class="qa-q">${prose(q.question)}</div>
    <div class="qa-a">${prose(q.answer)}</div>
  </div>`
}

function findingHtml(f) {
  const sev = SEV[f.severity] ?? SEV.nit

  return `<div class="finding ${sev.cls}" id="f${f.id}" data-ftitle="${esc(f.title)}">
    <div class="finding-head"><span class="sev ${sev.cls}">${sev.label}</span> <strong>${rich(f.title)}</strong><button class="cbtn" data-anchor="F|${f.id}" title="Kommentar zu diesem Finding">💬</button></div>
    <div class="finding-body">${prose(f.body)}</div>
    ${(qaByFinding.get(f.id) ?? []).map(qaHtml).join("\n")}
  </div>`
}

function renderHunk(path, hunk) {
  const rows = []

  for (const line of hunk.lines) {
    rows.push(
      `<tr class="${line.type}" data-f="${esc(path)}" data-l="${line.new ?? `-${line.old}`}"><td class="ln">${line.old ?? ""}</td><td class="ln">${line.new ?? ""}</td><td class="sign">${SIGN[line.type]}</td><td class="code">${esc(line.text)}</td></tr>`,
    )

    for (const f of findingsByFile.get(path) ?? []) {
      if (!f.placed && line.new !== null && line.new === f.line) {
        f.placed = true
        rows.push(`<tr class="finding-row"><td colspan="4">${findingHtml(f)}</td></tr>`)
      }
    }

    for (const q of qaByFile.get(path) ?? []) {
      const hit = q.oldLine != null ? line.old === q.oldLine : line.new !== null && line.new === q.line

      if (!q.placed && hit) rows.push(`<tr class="finding-row"><td colspan="4">${qaHtml(q)}</td></tr>`)
    }
  }

  return `<div class="hunk">${hunk.header ? `<div class="hunk-header">${esc(hunk.header)}</div>` : ""}<table>${rows.join("\n")}</table></div>`
}

const renderedFiles = new Set()

function renderFile(ref) {
  const file = diffFiles.get(ref.path)

  if (!file) return `<div class="file missing"><div class="file-header">${esc(ref.path)} — nicht im Diff gefunden</div></div>`
  renderedFiles.add(ref.path)

  const hunkIdxs = ref.hunks === "all" || ref.hunks == null ? file.hunks.map((_, i) => i) : ref.hunks
  let status = null

  if (file.oldPath === "/dev/null") status = "neu"
  else if (file.newPath === "/dev/null") status = "gelöscht"
  else if (file.oldPath !== file.newPath) status = `umbenannt von ${file.oldPath}`
  const partial = hunkIdxs.length < file.hunks.length ? `${hunkIdxs.length}/${file.hunks.length} Hunks` : null

  const body = file.binary
    ? `<div class="hunk-header">Binärdatei</div>`
    : hunkIdxs.map((i) => (file.hunks[i] ? renderHunk(ref.path, file.hunks[i]) : "")).join("\n")

  // findings/answers for this file that no rendered line matched: attach after the hunks
  const leftovers = (findingsByFile.get(ref.path) ?? []).filter((f) => !f.placed)
  leftovers.forEach((f) => (f.placed = true))
  const qaLeftovers = (qaByFile.get(ref.path) ?? []).filter((q) => !q.placed)

  return `<div class="file" id="file-${esc(ref.path).replace(/[^\w-]/g, "_")}">
    <div class="file-header"><span class="path">${esc(ref.path)}</span>${status ? `<span class="tag">${esc(status)}</span>` : ""}${partial ? `<span class="tag">${partial}</span>` : ""}</div>
    ${ref.note ? `<div class="file-note">${rich(ref.note)}</div>` : ""}
    ${body}
    ${leftovers.map(findingHtml).join("\n")}
    ${qaLeftovers.map(qaHtml).join("\n")}
  </div>`
}

// ---------- page assembly ----------

const chapters = (analysis.chapters ?? []).map(
  (ch, i) => `<section class="chapter" id="ch${i}">
    <h2>${rich(ch.title)}</h2>
    ${prose(ch.prose)}
    ${ch.figure ? `<figure class="fig" role="group">${ch.figure.svg}<figcaption>${rich(ch.figure.caption ?? "")}</figcaption></figure>` : ""}
    ${(ch.files ?? []).map(renderFile).join("\n")}
  </section>`,
)

// change panorama: per-file add/del bars computed from the diff itself
const stats = [...diffFiles.entries()]
  .map(([path, file]) => {
    let add = 0
    let del = 0

    for (const h of file.hunks)
      for (const l of h.lines) {
        if (l.type === "add") add++
        else if (l.type === "del") del++
      }

    return {path, add, del}
  })
  .sort((a, b) => b.add + b.del - (a.add + a.del))

const maxChange = Math.max(1, ...stats.map((s) => s.add + s.del))

const panorama = `<div class="panorama">
  ${stats
    .map((s) => {
      const w = (n) => Math.max(n ? 1.5 : 0, (n / maxChange) * 100).toFixed(1)

      return `<a class="prow" href="#file-${esc(s.path).replace(/[^\w-]/g, "_")}">
        <span class="pname">${esc(s.path)}</span>
        <span class="pcount">+${s.add} −${s.del}</span>
        <span class="pbar"><span class="badd" style="width:${w(s.add)}%"></span><span class="bdel" style="width:${w(s.del)}%"></span></span>
      </a>`
    })
    .join("\n")}
</div>`

const skippedPaths = new Set((analysis.skipped ?? []).map((s) => s.path))

const leftoverFiles = [...diffFiles.keys()].filter((p) => !renderedFiles.has(p) && !skippedPaths.has(p))

const appendix = leftoverFiles.length
  ? `<details class="chapter appendix"><summary>Weitere Änderungen (${leftoverFiles.length} Dateien)</summary>
      ${leftoverFiles.map((p) => renderFile({path: p, hunks: "all"})).join("\n")}
    </details>`
  : ""

const skippedNote = (analysis.skipped ?? []).length
  ? `<p class="skipped">Nicht dargestellt: ${(analysis.skipped ?? []).map((s) => `<code>${esc(s.path)}</code> (${esc(s.reason)})`).join(", ")}</p>`
  : ""

const unplaced = findings.filter((f) => !f.placed)

const toc = `<nav class="toc">
  <div class="toc-col">
    <h3>Kapitel</h3>
    <ol>${(analysis.chapters ?? []).map((ch, i) => `<li><a href="#ch${i}">${rich(ch.title)}</a></li>`).join("")}</ol>
  </div>
  ${
    findings.length
      ? `<div class="toc-col">
    <h3>Findings</h3>
    <ol>${findings
      .map((f) => {
        const sev = SEV[f.severity] ?? SEV.nit

        return `<li><a href="#f${f.id}"><span class="sev ${sev.cls}">${sev.label}</span> ${rich(f.title)}</a></li>`
      })
      .join("")}</ol>
  </div>`
      : ""
  }
  ${
    qas.length
      ? `<div class="toc-col">
    <h3>Antworten auf dein Feedback</h3>
    <ol>${qas.map((q) => `<li><a href="#q${q.idx}">${rich(q.question.length > 80 ? q.question.slice(0, 80) + "…" : q.question)}</a></li>`).join("")}</ol>
  </div>`
      : ""
  }
</nav>`

const unplacedQa = qas.filter((q) => !q.placed)

if (unplaced.length || unplacedQa.length) {
  // findings/answers whose file appears in no chapter and not in the appendix: render standalone so anchors resolve
  chapters.push(
    `<section class="chapter"><h2>Nicht zuordenbare Findings</h2>${unplaced.map(findingHtml).join("\n")}${unplacedQa.map(qaHtml).join("\n")}</section>`
  )
}

const html = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(analysis.title ?? "diffview")}</title>
<style>
:root {
  --bg: #ffffff; --fg: #1c1e21; --muted: #6a737d; --border: #d8dee4;
  --surface: #f6f8fa; --accent: #0757ba;
  --add-bg: #e6f4ea; --add-ln: #c3e6cd; --del-bg: #fbe9eb; --del-ln: #f5c6cb;
  --bug: #c62828; --bug-bg: #fdecea; --question: #a15c07; --question-bg: #fdf3e1; --nit: #57606a; --nit-bg: #f0f2f4;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0d1117; --fg: #d6dde4; --muted: #8b949e; --border: #30363d;
    --surface: #161b22; --accent: #539bf5;
    --add-bg: #12261e; --add-ln: #1b3a2a; --del-bg: #2d1517; --del-ln: #4b1e22;
    --bug: #f47067; --bug-bg: #2d1517; --question: #e0a955; --question-bg: #2b2111; --nit: #8b949e; --nit-bg: #1c2128;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.55 -apple-system, "Segoe UI", sans-serif; }
main { max-width: 62rem; margin: 0 auto; padding: 2rem 1.25rem 6rem; }
h1 { font-size: 1.6rem; margin: 0 0 .25rem; }
h2 { font-size: 1.2rem; margin: 2.5rem 0 .75rem; padding-top: 1.25rem; border-top: 1px solid var(--border); }
h3 { font-size: .8rem; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); margin: 0 0 .4rem; }
p { margin: .6rem 0; }
code { font: .86em ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--surface); border: 1px solid var(--border); border-radius: 4px; padding: .05em .3em; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
.subtitle { color: var(--muted); margin: 0 0 1rem; }
.verdict { background: var(--surface); border: 1px solid var(--border); border-left: 3px solid var(--accent); border-radius: 6px; padding: .75rem 1rem; margin: 1rem 0; }
.skipped { color: var(--muted); font-size: .85rem; }
.toc { display: flex; flex-wrap: wrap; gap: 2rem; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 1rem 1.25rem; margin: 1.5rem 0; }
.toc-col { min-width: 16rem; flex: 1; }
.toc ol { margin: 0; padding-left: 1.2rem; }
.toc li { margin: .2rem 0; }
.sev { display: inline-block; font-size: .68rem; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; border-radius: 999px; padding: .1em .55em; vertical-align: 1px; }
.sev.bug { color: var(--bug); background: var(--bug-bg); }
.sev.question { color: var(--question); background: var(--question-bg); }
.sev.nit { color: var(--nit); background: var(--nit-bg); }
.file { border: 1px solid var(--border); border-radius: 8px; margin: 1rem 0; overflow: hidden; }
.file-header { display: flex; align-items: center; gap: .6rem; background: var(--surface); border-bottom: 1px solid var(--border); padding: .5rem .8rem; font: .82rem ui-monospace, Menlo, monospace; font-weight: 600; }
.file-header .tag { font-weight: 400; color: var(--muted); border: 1px solid var(--border); border-radius: 999px; padding: 0 .5em; font-size: .72rem; }
.file-note { padding: .5rem .8rem; font-size: .85rem; color: var(--muted); border-bottom: 1px solid var(--border); }
.hunk + .hunk { border-top: 1px solid var(--border); }
.hunk-header { padding: .25rem .8rem; font: .75rem ui-monospace, Menlo, monospace; color: var(--muted); background: var(--surface); }
.hunk table { border-collapse: collapse; width: 100%; font: .8rem/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
.hunk td { padding: 0 .5em; vertical-align: top; }
.hunk .ln { width: 1%; min-width: 2.6em; text-align: right; color: var(--muted); user-select: none; font-size: .72rem; padding-top: .15em; }
.hunk .sign { width: 1%; user-select: none; color: var(--muted); }
.hunk .code { white-space: pre-wrap; word-break: break-word; width: 100%; }
tr.add { background: var(--add-bg); } tr.add .ln { background: var(--add-ln); }
tr.del { background: var(--del-bg); } tr.del .ln { background: var(--del-ln); }
.finding { border: 1px solid var(--border); border-radius: 6px; margin: .5rem .8rem; padding: .6rem .8rem; font-family: -apple-system, "Segoe UI", sans-serif; font-size: .875rem; background: var(--bg); scroll-margin-top: 1rem; }
.finding.bug { border-left: 3px solid var(--bug); }
.finding.question { border-left: 3px solid var(--question); }
.finding.nit { border-left: 3px solid var(--nit); }
.finding-head { margin-bottom: .25rem; }
.finding-body p { margin: .35rem 0; color: var(--fg); }
tr.finding-row td { padding: 0; }
.chapter.appendix { margin-top: 2.5rem; }
.chapter.appendix summary { cursor: pointer; font-size: 1.1rem; font-weight: 600; padding-top: 1.25rem; border-top: 1px solid var(--border); }
.file.missing .file-header { color: var(--bug); }
.hunk .ln { cursor: cell; }
.hunk .ln:hover { color: var(--accent); }
.cbtn { margin-left: auto; border: none; background: none; cursor: pointer; font-size: .85rem; opacity: .6; }
.cbtn:hover { opacity: 1; }
.finding-head { display: flex; align-items: baseline; gap: .45rem; }
.comment { border: 1px solid var(--accent); border-left-width: 3px; border-radius: 6px; margin: .4rem .8rem; padding: .5rem .7rem; font-family: -apple-system, "Segoe UI", sans-serif; font-size: .875rem; background: var(--surface); display: flex; gap: .6rem; align-items: flex-start; }
.comment .txt { flex: 1; white-space: pre-wrap; }
.comment .del { border: none; background: none; color: var(--muted); cursor: pointer; font-size: .9rem; }
.comment .del:hover { color: var(--bug); }
.ceditor { margin: .4rem .8rem; }
.ceditor textarea { width: 100%; min-height: 4.5rem; font: .875rem/1.4 -apple-system, "Segoe UI", sans-serif; color: var(--fg); background: var(--bg); border: 1px solid var(--accent); border-radius: 6px; padding: .5rem .7rem; resize: vertical; }
.ceditor .actions { display: flex; gap: .5rem; margin-top: .3rem; }
.ceditor button { font-size: .8rem; border: 1px solid var(--border); border-radius: 6px; background: var(--surface); color: var(--fg); padding: .25rem .7rem; cursor: pointer; }
.ceditor button.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.fab { position: fixed; right: 1.25rem; bottom: 1.25rem; z-index: 10; border: 1px solid var(--border); border-radius: 999px; background: var(--accent); color: #fff; font: 600 .85rem -apple-system, "Segoe UI", sans-serif; padding: .6rem 1.1rem; cursor: pointer; box-shadow: 0 2px 10px rgba(0,0,0,.25); }
.fab[disabled] { opacity: .4; cursor: default; }
tr.comment-row td { padding: 0; }
.qa { border: 1px solid var(--border); border-left: 3px solid var(--accent); border-radius: 6px; margin: .5rem .8rem; padding: .55rem .8rem; font-family: -apple-system, "Segoe UI", sans-serif; font-size: .875rem; background: var(--surface); }
.qa-q { color: var(--muted); font-style: italic; }
.qa-q p::before { content: "Frage: "; font-weight: 600; font-style: normal; }
.qa-a { margin-top: .35rem; }
.fig { margin: 1.25rem 0; padding: 1rem; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); }
.fig svg { display: block; max-width: 100%; height: auto; margin: 0 auto; }
.fig figcaption { margin-top: .6rem; font-size: .82rem; color: var(--muted); text-align: center; }
.panorama { border: 1px solid var(--border); border-radius: 8px; padding: .6rem .9rem; margin: 1rem 0 2rem; display: grid; grid-template-columns: minmax(0,1fr) auto minmax(6rem, 14rem); gap: .15rem .8rem; align-items: center; }
.prow { display: contents; color: inherit; }
.prow:hover .pname { color: var(--accent); }
.pname { font: .74rem ui-monospace, Menlo, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pcount { font: .7rem ui-monospace, Menlo, monospace; color: var(--muted); white-space: nowrap; }
.pbar { display: flex; gap: 2px; height: .55rem; }
.badd { background: #4caf7d; border-radius: 2px; }
.bdel { background: #e5735f; border-radius: 2px; }
:target { animation: flash 1.6s ease-out; }
@keyframes flash { 0% { box-shadow: 0 0 0 3px var(--accent); } 100% { box-shadow: 0 0 0 3px transparent; } }
</style>
</head>
<body>
<main>
<h1>${esc(analysis.title ?? "diffview")}</h1>
${analysis.subtitle ? `<p class="subtitle">${rich(analysis.subtitle)}</p>` : ""}
${analysis.verdict ? `<div class="verdict">${prose(analysis.verdict)}</div>` : ""}
${toc}
${panorama}
${chapters.join("\n")}
${appendix}
${skippedNote}
</main>
<button class="fab" id="fab" disabled>Prompt kopieren</button>
<script>
(() => {
  // Comments live in localStorage only — the HTML file itself stays untouched.
  const KEY = "diffview:" + location.pathname.split("/").pop()
  const TITLE = document.title
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {} } catch { return {} } }
  const save = () => { localStorage.setItem(KEY, JSON.stringify(data)); renderFab() }
  let data = load() // anchor -> [text, ...]; anchor = "L|<file>|<line>" | "F|<finding-id>"

  const fab = document.getElementById("fab")
  const count = () => Object.values(data).reduce((n, list) => n + list.length, 0)

  const anchorTarget = (anchor) => {
    const p = anchor.split("|")
    if (p[0] === "F") return document.getElementById("f" + p[1])
    return document.querySelector('tr[data-f="' + CSS.escape(p[1]) + '"][data-l="' + p[2] + '"]')
  }

  const commentNode = (anchor, idx) => {
    const box = document.createElement("div")
    box.className = "comment"
    const txt = document.createElement("div")
    txt.className = "txt"
    txt.textContent = data[anchor][idx]
    const del = document.createElement("button")
    del.className = "del"
    del.textContent = "✕"
    del.title = "Kommentar löschen"
    del.onclick = () => {
      data[anchor].splice(idx, 1)
      if (!data[anchor].length) delete data[anchor]
      save(); renderAll()
    }
    box.append(txt, del)
    return box
  }

  const mountAfterRow = (tr, el) => {
    const row = document.createElement("tr")
    row.className = "comment-row"
    const td = document.createElement("td")
    td.colSpan = 4
    td.append(el)
    row.append(td)
    tr.after(row)
    return row
  }

  const renderAll = () => {
    document.querySelectorAll("tr.comment-row, .finding .comment, .ceditor").forEach((n) => n.remove())
    Object.keys(data).forEach((anchor) => {
      const target = anchorTarget(anchor)
      if (!target) return
      data[anchor].forEach((_, idx) => {
        const node = commentNode(anchor, idx)
        if (anchor[0] === "F") target.append(node)
        else mountAfterRow(target, node)
      })
    })
    renderFab()
  }

  const renderFab = () => {
    const n = count()
    fab.disabled = !n
    fab.textContent = n ? "Prompt kopieren (" + n + ")" : "Prompt kopieren"
  }

  const openEditor = (anchor) => {
    document.querySelectorAll(".ceditor").forEach((n) => { n.closest("tr.comment-row") ? n.closest("tr.comment-row").remove() : n.remove() })
    const target = anchorTarget(anchor)
    if (!target) return
    const wrap = document.createElement("div")
    wrap.className = "ceditor"
    const ta = document.createElement("textarea")
    ta.placeholder = "Kommentar oder Frage…  (⌘↵ speichert, Esc bricht ab)"
    const actions = document.createElement("div")
    actions.className = "actions"
    const ok = document.createElement("button")
    ok.className = "primary"
    ok.textContent = "Speichern"
    const cancel = document.createElement("button")
    cancel.textContent = "Abbrechen"
    const submit = () => {
      const text = ta.value.trim()
      if (text) { (data[anchor] = data[anchor] || []).push(text); save() }
      renderAll()
    }
    ok.onclick = submit
    cancel.onclick = renderAll
    ta.onkeydown = (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit()
      if (e.key === "Escape") renderAll()
    }
    actions.append(ok, cancel)
    wrap.append(ta, actions)
    if (anchor[0] === "F") target.append(wrap)
    else mountAfterRow(target, wrap)
    ta.focus()
  }

  document.addEventListener("click", (e) => {
    const cbtn = e.target.closest(".cbtn")
    if (cbtn) { openEditor(cbtn.dataset.anchor); return }
    const cell = e.target.closest("td.ln")
    const tr = cell && cell.closest("tr[data-f]")
    if (tr) openEditor("L|" + tr.dataset.f + "|" + tr.dataset.l)
  })

  const buildPrompt = () => {
    const parts = ["Feedback zu meiner diffview-Lesung „" + TITLE + "“:"]
    Object.keys(data).forEach((anchor) => {
      const p = anchor.split("|")
      const target = anchorTarget(anchor)
      let head, quote = ""
      if (p[0] === "F") {
        head = "## Zu Finding „" + ((target && target.dataset.ftitle) || "#" + p[1]) + "“"
      } else {
        head = "## " + p[1] + (p[2][0] === "-" ? " (entfernte Zeile " + p[2].slice(1) + ")" : ":" + p[2])
        const code = target && target.querySelector(".code")
        if (code) quote = "> " + code.textContent.trim().slice(0, 160) + "\\n"
      }
      data[anchor].forEach((text) => parts.push(head + "\\n" + quote + text))
    })
    return parts.join("\\n\\n")
  }

  fab.onclick = async () => {
    const prompt = buildPrompt()
    try {
      await navigator.clipboard.writeText(prompt)
    } catch {
      const ta = document.createElement("textarea")
      ta.value = prompt
      document.body.append(ta)
      ta.select()
      document.execCommand("copy")
      ta.remove()
    }
    const n = count()
    fab.textContent = "Kopiert ✓"
    setTimeout(() => { fab.textContent = "Prompt kopieren (" + n + ")" }, 1500)
  }

  renderAll()
})()
</script>
</body>
</html>`

// self-check: the embedded script is authored inside a template literal, where
// escaping mistakes (e.g. \n collapsing to a raw newline) silently produce a
// page whose interactivity is dead. Fail the build instead.
const embedded = html.match(/<script>([\s\S]*)<\/script>/)

compileFunction(embedded[1])

for (const fig of (analysis.chapters ?? []).map((c) => c.figure).filter(Boolean)) {
  if (!/^\s*<svg[\s>]/.test(fig.svg) || /<script|<foreignObject|href\s*=\s*"(?!#)/i.test(fig.svg))
    throw new Error("figure.svg must be a self-contained inline <svg> (no scripts, no external refs)")
}

writeFileSync(outPath, html)

console.log(`written: ${outPath} (${(html.length / 1024).toFixed(0)} kB, ${diffFiles.size} files, ${findings.length} findings)`)
