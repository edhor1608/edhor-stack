import {spawnSync} from 'node:child_process'
import {readFileSync, realpathSync} from 'node:fs'
import {dirname, join, relative, resolve, sep} from 'node:path'
import {fileURLToPath} from 'node:url'

const lintDir = dirname(fileURLToPath(import.meta.url))
// Commit, gegen den "geänderte Zeilen" bestimmt werden. Der Stop-Hook setzt hier den
// HEAD vom Session-Start, damit auch schon committete Änderungen zählen.
export const lintBase = process.env.PERSONAL_LINT_BASE || 'HEAD'

function runGit(args, cwd) {
  const options = {cwd, encoding: 'utf8'}
  const result = spawnSync('git', args, options)
  return result.error?.code === 'ENOENT'
    ? spawnSync('/usr/bin/git', args, options)
    : result
}

export function parseChangedLines(diff) {
  const lines = new Set()
  const hunks = diff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)
  for (const hunk of hunks) {
    const start = Number(hunk[1])
    const count = hunk[2] === undefined ? 1 : Number(hunk[2])
    for (let offset = 0; offset < count; offset += 1) lines.add(start + offset)
  }
  return lines
}

export function changedLinesForFile(filename) {
  const rootResult = runGit(['rev-parse', '--show-toplevel'], dirname(filename))
  if (rootResult.status !== 0) return null

  const root = realpathSync(rootResult.stdout.trim())
  const path = relative(root, realpathSync(filename))
  const tracked = runGit(['ls-files', '--error-unmatch', '--', path], root)
  if (tracked.status !== 0) return null

  const diff = runGit(['diff', '--no-ext-diff', '--unified=0', lintBase, '--', path], root)
  return diff.status === 0 ? parseChangedLines(diff.stdout) : null
}

export function diagnosticTouchesChangedLine(diagnostic, changedLines, source = '') {
  if (changedLines === null) return true
  const sourceBytes = Buffer.from(source)
  return diagnostic.labels.some((label) => {
    const start = label.span.line
    const end =
      start +
      sourceBytes
        .subarray(label.span.offset, label.span.offset + label.span.length)
        .toString()
        .split('\n').length -
      1
    return [...changedLines].some((line) => line >= start && line <= end)
  })
}

function main() {
  const files = process.argv.slice(2).map((file) => resolve(file))
  if (files.length === 0) return

  const binary = join(lintDir, 'node_modules', '.bin', 'oxlint')
  const result = spawnSync(
    binary,
    [
      '--type-aware',
      '--disable-nested-config',
      '--no-ignore',
      '--format',
      'json',
      '--config',
      join(lintDir, 'type-aware.oxlintrc.json'),
      ...files,
    ],
    {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      env: {
        ...process.env,
        PATH: `${join(lintDir, 'node_modules', '.bin')}:${process.env.PATH ?? ''}`,
      },
    },
  )

  let output
  try {
    output = JSON.parse(result.stdout)
  } catch {
    const reason = result.stderr.trim() || result.stdout.trim() || result.error?.message
    if (reason) console.log(`personal/type-aware-setup: ${reason}`)
    return
  }

  const changedLines = new Map()
  const sources = new Map()
  for (const diagnostic of output.diagnostics) {
    const direct = resolve(process.cwd(), diagnostic.filename)
    const suffix = `${sep}${diagnostic.filename.split('/').join(sep)}`
    const matches = files.filter((file) => file.endsWith(suffix))
    let filename
    if (files.includes(direct)) filename = direct
    else if (matches.length === 1) filename = matches[0]
    if (!filename) continue

    if (!changedLines.has(filename)) {
      changedLines.set(filename, changedLinesForFile(filename))
      sources.set(filename, readFileSync(filename, 'utf8'))
    }
    if (!diagnosticTouchesChangedLine(diagnostic, changedLines.get(filename), sources.get(filename))) continue

    const span = diagnostic.labels[0]?.span
    const line = span?.line ?? 1
    const column = span?.column ?? 1
    console.log(`${filename}:${line}:${column}: ${diagnostic.severity} ${diagnostic.code}: ${diagnostic.message}`)
  }
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  main()
}
