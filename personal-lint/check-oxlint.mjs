import {spawnSync} from 'node:child_process'
import {existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {dirname, join, relative, resolve, sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import ts from 'typescript'
import {changedLinesForFile, diagnosticTouchesChangedLine, lintBase} from './check-type-aware.mjs'
import {lintDisableDirective} from './rules/lint-disable-directive.mjs'

const lintDir = dirname(fileURLToPath(import.meta.url))
const usageConfig = [
  process.env.AGENTS_USAGE && join(lintDir, `usage.oxlintrc-${process.env.AGENTS_USAGE}.json`),
  join(lintDir, 'usage.oxlintrc.json'),
  join(lintDir, '.oxlintrc.json'),
].find((path) => path && existsSync(path))

function runOxlint(files) {
  const cwd = realpathSync(process.cwd())
  const commandFiles = files.map((file) => {
    const canonicalFile = realpathSync(file)
    const path = relative(cwd, canonicalFile)
    return path && path !== '..' && !path.startsWith(`..${sep}`) ? path : file
  })
  return spawnSync(
    join(lintDir, 'node_modules', '.bin', 'oxlint'),
    [
      '--disable-nested-config',
      '--no-ignore',
      '--format',
      'json',
      '--config',
      usageConfig,
      ...commandFiles,
    ],
    {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024},
  )
}

function fingerprint(diagnostic, source) {
  return JSON.stringify([
    diagnostic.severity,
    diagnostic.code,
    diagnostic.message,
    diagnostic.labels.map((label) => [
      label.label ?? '',
      Buffer.from(source)
        .subarray(label.span.offset, label.span.offset + label.span.length)
        .toString(),
    ]),
  ])
}

function filenameForDiagnostic(diagnostic, files) {
  const direct = resolve(process.cwd(), diagnostic.filename)
  const suffix = `${sep}${diagnostic.filename.split('/').join(sep)}`
  const matches = files.filter((file) => file.endsWith(suffix))
  if (files.includes(direct)) return direct
  if (matches.length === 1) return matches[0]
}

function baselineCountsForFiles(files) {
  const countsByFile = new Map()
  let ready = true
  const baselineRoot = mkdtempSync(join(tmpdir(), 'personal-lint-baseline-'))
  try {
    const originals = new Map()
    const sources = new Map()
    for (const [index, filename] of files.entries()) {
      const rootResult = spawnSync('git', ['-C', dirname(filename), 'rev-parse', '--show-toplevel'], {
        encoding: 'utf8',
      })
      if (rootResult.status !== 0) continue

      const root = realpathSync(rootResult.stdout.trim())
      const path = relative(root, realpathSync(filename))
      if (path === '..' || path.startsWith(`..${sep}`)) continue
      const headResult = spawnSync('git', ['-C', root, 'show', `${lintBase}:${path}`], {encoding: 'utf8'})
      if (headResult.status !== 0) continue

      const baselineFile = join(baselineRoot, String(index), path)
      mkdirSync(dirname(baselineFile), {recursive: true})
      writeFileSync(baselineFile, headResult.stdout)
      originals.set(baselineFile, filename)
      sources.set(baselineFile, headResult.stdout)
    }

    if (originals.size === 0) return {countsByFile, ready}

    const baselineResult = runOxlint([...originals.keys()])
    try {
      const baselineOutput = JSON.parse(baselineResult.stdout)
      for (const diagnostic of baselineOutput.diagnostics) {
        const baselineFile = filenameForDiagnostic(diagnostic, [...originals.keys()])
        const original = originals.get(baselineFile)
        if (!original) continue
        const key = fingerprint(diagnostic, sources.get(baselineFile))
        const counts = countsByFile.get(original) ?? new Map()
        counts.set(key, (counts.get(key) ?? 0) + 1)
        countsByFile.set(original, counts)
      }
    } catch {
      ready = false
    }
    return {countsByFile, ready}
  } finally {
    rmSync(baselineRoot, {recursive: true, force: true})
  }
}

// oxlint-disable-next-line personal/no-one-off-helper -- keeps reportNewDiagnostics within its complexity limit
function suppressUnchangedCycleDiagnostic(diagnostic, touchesChangedLine) {
  return diagnostic.code === 'import(no-cycle)' && !touchesChangedLine
}

function reportNewDiagnostics(output, files, baselineCounts, baselineReady) {
  const changedLines = new Map()
  const sources = new Map()
  const diagnostics = []
  for (const diagnostic of output.diagnostics) {
    const filename = filenameForDiagnostic(diagnostic, files)
    if (!filename) continue

    if (!changedLines.has(filename)) {
      changedLines.set(filename, changedLinesForFile(filename))
      sources.set(filename, readFileSync(filename, 'utf8'))
    }
    const touchesChangedLine = diagnosticTouchesChangedLine(
      diagnostic,
      changedLines.get(filename),
      sources.get(filename),
    )
    const key = fingerprint(diagnostic, sources.get(filename))
    // Die temporäre HEAD-Baseline bildet keinen auflösbaren Modulgraphen ab.
    // Neue Importzyklen entstehen durch geänderte Imports; alte Zyklen bleiben still.
    const suppressed = suppressUnchangedCycleDiagnostic(diagnostic, touchesChangedLine)
    diagnostics.push({diagnostic, filename, key, touchesChangedLine, suppressed})
  }

  if (baselineReady) {
    for (const item of diagnostics) {
      if (item.touchesChangedLine) continue
      const counts = baselineCounts.get(item.filename)
      const baselineCount = counts?.get(item.key) ?? 0
      if (baselineCount === 0) continue
      counts.set(item.key, baselineCount - 1)
      item.suppressed = true
    }
  }

  for (const item of diagnostics) {
    if (item.suppressed || (!baselineReady && !item.touchesChangedLine)) continue
    const {diagnostic, filename} = item

    const span = diagnostic.labels[0]?.span
    const line = span?.line ?? 1
    const column = span?.column ?? 1
    const message = `${filename}:${line}:${column}: ${diagnostic.severity} ${diagnostic.code}: ${diagnostic.message}`
    if (diagnostic.severity === 'error') console.log(message)
    else console.error(message)
  }
}

function reportSelfDisablingDirectives(files) {
  for (const filename of files) {
    const source = readFileSync(filename, 'utf8')
    const changedLines = changedLinesForFile(filename)
    const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.JSX, source)
    for (let token = scanner.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
      if (
        token !== ts.SyntaxKind.SingleLineCommentTrivia &&
        token !== ts.SyntaxKind.MultiLineCommentTrivia
      ) {
        continue
      }
      const raw = scanner.getTokenText()
      const directive = lintDisableDirective({
        value: token === ts.SyntaxKind.SingleLineCommentTrivia ? raw.slice(2) : raw.slice(2, -2),
      })
      if (
        directive?.tool !== 'oxlint' ||
        directive.rules ||
        (directive.scope !== 'file' && directive.scope !== 'line')
      ) {
        continue
      }

      const start = source.slice(0, scanner.getTokenPos()).split('\n').length
      const end = start + raw.split('\n').length - 1
      if (changedLines !== null && ![...changedLines].some((line) => line >= start && line <= end)) {
        continue
      }
      console.log(
        `${filename}:${start}:1: error personal(no-unlimited-lint-disable): Name the lint rule being disabled instead of disabling every rule.`,
      )
      if (!directive.reason) {
        console.log(
          `${filename}:${start}:1: error personal(require-lint-disable-reason): Explain the exception after \`--\`.`,
        )
      }
    }
  }
}

function main() {
  const files = process.argv.slice(2).map((file) => resolve(file))
  if (files.length === 0) return

  const result = runOxlint(files)

  let output
  try {
    output = JSON.parse(result.stdout)
  } catch {
    const reason = result.stderr.trim() || result.stdout.trim() || result.error?.message
    if (reason) console.log(`personal/oxlint-setup: ${reason}`)
    return
  }

  const {countsByFile: baselineCounts, ready: baselineReady} = baselineCountsForFiles(files)
  reportNewDiagnostics(output, files, baselineCounts, baselineReady)
  reportSelfDisablingDirectives(files)
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  main()
}
