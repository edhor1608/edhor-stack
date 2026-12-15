// Klassifiziert benannte Exports als unbenutzt oder nur von Tests benutzt.
// Ausgenommen: export default, Re-Exports und index-Dateien als wahrscheinliche Entrypoints.
import ts from 'typescript'
import {spawnSync} from 'node:child_process'
import {readFileSync, realpathSync} from 'node:fs'
import {basename, relative, sep} from 'node:path'
import {fileURLToPath} from 'node:url'

const namedDeclarationChecks = [
  ts.isFunctionDeclaration,
  ts.isClassDeclaration,
  ts.isTypeAliasDeclaration,
  ts.isInterfaceDeclaration,
  ts.isEnumDeclaration,
]

export function namedExports(file) {
  const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, false)
  const names = new Set()

  for (const stmt of src.statements) {
    const mods = ts.canHaveModifiers(stmt) ? ts.getModifiers(stmt) : undefined
    const isExported = mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    const isDefault = mods?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)

    if (isExported && !isDefault) {
      if (ts.isVariableStatement(stmt)) {
        for (const declaration of stmt.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name)) names.add(declaration.name.text)
        }
      } else if (
        namedDeclarationChecks.some((check) => check(stmt)) &&
        stmt.name
      ) {
        names.add(stmt.name.text)
      }
    }

    if (
      ts.isExportDeclaration(stmt) &&
      !stmt.moduleSpecifier &&
      stmt.exportClause &&
      ts.isNamedExports(stmt.exportClause)
    ) {
      for (const element of stmt.exportClause.elements) names.add(element.name.text)
    }
  }

  return [...names]
}

export function isTestFile(file) {
  const path = file.split(sep).join('/')
  return (
    /\.(?:test|spec)\.[^/]+$/.test(path) ||
    /(?:^|\/)(?:__tests__|__mocks__|test|tests|fixtures|test-utils?)(?:\/|$)/.test(path)
  )
}

function filesContainingNames(root, sourceFile, names) {
  const sourcePath = relative(root, sourceFile).split(sep).join('/')
  const patterns = names.flatMap((name) => [
    '-e',
    `(^|[^A-Za-z0-9_$])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z0-9_$]|$)`,
  ])
  const result = spawnSync(
    'rg',
    [
      '--json',
      ...patterns,
      '-g',
      '*.{js,jsx,ts,tsx,mjs,cjs,mts,cts}',
      '-g',
      `!${sourcePath}`,
      '.',
    ],
    {cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024},
  )
  if (result.status !== 0 && result.status !== 1) return undefined

  const filesByName = new Map(names.map((name) => [name, new Set()]))
  const patternsByName = new Map(
    names.map((name) => [
      name,
      new RegExp(
        `(^|[^A-Za-z0-9_$])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_$])`,
      ),
    ]),
  )
  for (const line of result.stdout.split('\n')) {
    if (!line) continue
    const event = JSON.parse(line)
    if (event.type !== 'match') continue
    const text = event.data.lines.text
    const file = event.data.path.text.replace(/^\.\//, '')
    for (const [name, pattern] of patternsByName) {
      if (pattern.test(text)) filesByName.get(name).add(file)
    }
  }
  return filesByName
}

export function classifyExports(root, file) {
  const canonicalRoot = realpathSync(root)
  const canonicalFile = realpathSync(file)
  if (
    isTestFile(relative(canonicalRoot, canonicalFile)) ||
    /^index\.(?:js|jsx|ts|tsx|mjs|cjs|mts|cts)$/.test(basename(canonicalFile))
  ) {
    return []
  }

  const names = namedExports(canonicalFile)
  if (names.length === 0) return []
  const filesByName = filesContainingNames(canonicalRoot, canonicalFile, names)
  if (!filesByName) return []

  const classifications = []
  for (const name of names) {
    const matches = [...filesByName.get(name)]
    if (matches.length === 0) classifications.push({kind: 'unused', name})
    else if (matches.every(isTestFile)) classifications.push({kind: 'test-only', name})
  }
  return classifications
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  if (process.argv[2] === '--classify') {
    const classifications = classifyExports(process.argv[3], process.argv[4])
    if (classifications.length) {
      process.stdout.write(classifications.map(({kind, name}) => `${kind}\t${name}`).join('\n') + '\n')
    }
  } else {
    const names = namedExports(process.argv[2])
    if (names.length) process.stdout.write(names.join('\n') + '\n')
  }
}
