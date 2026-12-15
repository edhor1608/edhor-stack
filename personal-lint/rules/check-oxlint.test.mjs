import assert from 'node:assert/strict'
import {execFileSync, spawnSync} from 'node:child_process'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

delete process.env.AGENTS_USAGE
const repository = mkdtempSync(join(tmpdir(), 'personal-lint-oxlint-'))
process.on('exit', () => rmSync(repository, {recursive: true, force: true}))
const runner = fileURLToPath(new URL('../check-oxlint.mjs', import.meta.url))
execFileSync('/usr/bin/git', ['init', '-q'], {cwd: repository})
execFileSync('/usr/bin/git', ['config', 'user.email', 'personal-lint@example.invalid'], {cwd: repository})
execFileSync('/usr/bin/git', ['config', 'user.name', 'personal-lint'], {cwd: repository})

const errorFile = join(repository, 'error.ts')
writeFileSync(errorFile, 'debugger\nconsole.log(1)\n')
execFileSync('/usr/bin/git', ['add', 'error.ts'], {cwd: repository})
execFileSync('/usr/bin/git', ['commit', '-qm', 'error fixture'], {cwd: repository})

writeFileSync(errorFile, 'debugger\nconsole.log(2)\n')
const changedConsole = spawnSync(process.execPath, [runner, errorFile], {encoding: 'utf8'}).stdout
assert.doesNotMatch(changedConsole, /eslint\(no-console\)/)
assert.doesNotMatch(changedConsole, /error\.ts:1:/)

writeFileSync(errorFile, 'debugger\nconsole.log(2)\ndebugger\n')
const errorResult = spawnSync(process.execPath, [runner, errorFile], {encoding: 'utf8'})
assert.match(errorResult.stdout, /error\.ts:3:1: error eslint\(no-debugger\)/)
assert.doesNotMatch(errorResult.stdout, /error\.ts:1:/)

const warningFile = join(repository, 'warning.ts')
writeFileSync(warningFile, 'let value = 1\nvoid value\n')
const warningResult = spawnSync(process.execPath, [runner, warningFile], {encoding: 'utf8'})
assert.equal(warningResult.stdout, '')
assert.match(warningResult.stderr, /warning typescript\(prefer-as-const\)|warning eslint\(prefer-const\)/)

const deletionFile = join(repository, 'deletion.ts')
writeFileSync(deletionFile, 'const value = 1\nconsole.log(value)\n')
execFileSync('/usr/bin/git', ['add', 'deletion.ts'], {cwd: repository})
execFileSync('/usr/bin/git', ['commit', '-qm', 'deletion fixture'], {cwd: repository})
writeFileSync(deletionFile, 'const value = 1\n')
assert.match(
  spawnSync(process.execPath, [runner, deletionFile], {encoding: 'utf8'}).stdout,
  /deletion\.ts:1:7: error eslint\(no-unused-vars\)/,
)

const unicodeFile = join(repository, 'unicode.ts')
writeFileSync(unicodeFile, 'export const value = "😀"\ndebugger\n')
execFileSync('/usr/bin/git', ['add', 'unicode.ts'], {cwd: repository})
execFileSync('/usr/bin/git', ['commit', '-qm', 'unicode fixture'], {cwd: repository})
writeFileSync(unicodeFile, 'export const value = "😀😀"\ndebugger\n')
assert.equal(spawnSync(process.execPath, [runner, unicodeFile], {encoding: 'utf8'}).stdout, '')

const impliedEvalFile = join(repository, 'implied-eval.js')
writeFileSync(impliedEvalFile, 'setTimeout("console.log(1)", 0)\n')
assert.match(
  spawnSync(process.execPath, [runner, impliedEvalFile], {encoding: 'utf8'}).stdout,
  /error eslint\(no-implied-eval\)/,
)

const duplicateFile = join(repository, 'duplicate.ts')
writeFileSync(duplicateFile, 'console.log("legacy")\ndebugger\n')
execFileSync('/usr/bin/git', ['add', 'duplicate.ts'], {cwd: repository})
execFileSync('/usr/bin/git', ['commit', '-qm', 'duplicate fixture'], {cwd: repository})
writeFileSync(duplicateFile, 'debugger\nconsole.log("new")\nconsole.log("legacy")\ndebugger\n')
const duplicateResult = spawnSync(process.execPath, [runner, duplicateFile], {encoding: 'utf8'}).stdout
assert.match(duplicateResult, /duplicate\.ts:1:1: error eslint\(no-debugger\)/)
assert.doesNotMatch(duplicateResult, /duplicate\.ts:4:/)

const suppressionFile = join(repository, 'suppression.ts')
writeFileSync(suppressionFile, '// eslint-disable-next-line\ndebugger\n')
const suppressionResult = spawnSync(process.execPath, [runner, suppressionFile], {encoding: 'utf8'})
assert.match(suppressionResult.stdout, /error personal\(no-unlimited-lint-disable\)/)
assert.match(suppressionResult.stdout, /error personal\(require-lint-disable-reason\)/)

const oxlintSuppressionFile = join(repository, 'oxlint-suppression.ts')
writeFileSync(oxlintSuppressionFile, '/* oxlint-disable -- generated adapter */\ndebugger\n')
assert.match(
  spawnSync(process.execPath, [runner, oxlintSuppressionFile], {encoding: 'utf8'}).stdout,
  /error personal\(no-unlimited-lint-disable\)/,
)

const unexplainedOxlintSuppressionFile = join(repository, 'unexplained-oxlint-suppression.ts')
writeFileSync(unexplainedOxlintSuppressionFile, '/* oxlint-disable */\ndebugger\n')
const unexplainedOxlintSuppression = spawnSync(
  process.execPath,
  [runner, unexplainedOxlintSuppressionFile],
  {encoding: 'utf8'},
).stdout
assert.match(unexplainedOxlintSuppression, /error personal\(no-unlimited-lint-disable\)/)
assert.match(unexplainedOxlintSuppression, /error personal\(require-lint-disable-reason\)/)

const legacyOxlintSuppressionFile = join(repository, 'legacy-oxlint-suppression.ts')
writeFileSync(legacyOxlintSuppressionFile, '/* oxlint-disable */\nexport const value = 1\n')
execFileSync('/usr/bin/git', ['add', 'legacy-oxlint-suppression.ts'], {cwd: repository})
execFileSync('/usr/bin/git', ['commit', '-qm', 'legacy suppression fixture'], {cwd: repository})
writeFileSync(legacyOxlintSuppressionFile, '/* oxlint-disable */\nexport const value = 2\n')
assert.equal(
  spawnSync(process.execPath, [runner, legacyOxlintSuppressionFile], {encoding: 'utf8'}).stdout,
  '',
)

const todoFile = join(repository, 'todo.ts')
writeFileSync(todoFile, '// TODO: clean this up later\nexport const value = 1\n')
assert.match(
  spawnSync(process.execPath, [runner, todoFile], {encoding: 'utf8'}).stdout,
  /error personal\(require-issue-reference-for-todo\)/,
)

const commentedFile = join(repository, 'commented.ts')
writeFileSync(commentedFile, '// const oldValue = loadValue()\nexport const value = 1\n')
assert.match(
  spawnSync(process.execPath, [runner, commentedFile], {encoding: 'utf8'}).stderr,
  /warning personal\(no-commented-out-code\)/,
)

const catchFile = join(repository, 'catch.ts')
writeFileSync(catchFile, 'export function load() { try { return work() } catch { return null } }\n')
assert.match(
  spawnSync(process.execPath, [runner, catchFile], {encoding: 'utf8'}).stderr,
  /warning personal\(no-silent-catch-fallback\)/,
)

function lintFixture(name, source) {
  const file = join(repository, name)
  writeFileSync(file, source)
  return spawnSync(process.execPath, [runner, file], {cwd: repository, encoding: 'utf8'})
}

const javascriptBuiltins = lintFixture(
  'js-builtins.ts',
  `console.log('debug')
export function choose(value) { if (value) { return 1 } else { return 2 } }
export const hasValue = [1, 2].indexOf(1) !== -1
`,
).stdout
assert.doesNotMatch(javascriptBuiltins, /eslint\(no-console\)/)
assert.match(javascriptBuiltins, /eslint\(no-else-return\)/)
assert.match(javascriptBuiltins, /unicorn\(prefer-includes\)/)

const allowedConsole = lintFixture(
  'allowed-console.ts',
  `console.warn('warning')
console.error('error')
`,
).stdout
assert.doesNotMatch(allowedConsole, /eslint\(no-console\)/)

assert.match(
  lintFixture(
    'react-hooks.tsx',
    `import {useState} from 'react'
export function Example({condition}) {
  if (condition) useState(0)
  return null
}
`,
  ).stdout,
  /react\(hooks\)/,
)

assert.match(
  lintFixture(
    'react-immutability.tsx',
    `import {useState} from 'react'
export function Example() {
  const [state] = useState({value: 0})
  state.value = 1
  return <div>{state.value}</div>
}
`,
  ).stderr,
  /react\(immutability\)/,
)

assert.match(
  lintFixture(
    'react-set-state-in-effect.tsx',
    `import {useEffect, useState} from 'react'
export function Example() {
  const [value, setValue] = useState(0)
  useEffect(() => setValue(1), [])
  return <div>{value}</div>
}
`,
  ).stderr,
  /react\(set-state-in-effect\)/,
)

assert.match(
  lintFixture(
    'react-static-components.tsx',
    `export function Outer() {
  function Inner() { return <div /> }
  return <Inner />
}
`,
  ).stdout,
  /react\(static-components\)/,
)

const passThrough = lintFixture(
  'pass-through.ts',
  'function loadUser(id) { return repository.loadUser(id) }\nloadUser(userId)\n',
)
assert.match(passThrough.stderr, /personal\(no-pass-through-wrapper\)/)
assert.doesNotMatch(
  passThrough.stdout + passThrough.stderr,
  /personal\(no-one-off-helper\)/,
)

assert.match(
  lintFixture('empty-catch.ts', 'try { removeTemporaryFile() } catch {}\n').stdout,
  /personal\(no-empty-catch-without-reason\)/,
)
assert.doesNotMatch(
  lintFixture(
    'explained-empty-catch.ts',
    'try { removeTemporaryFile() } catch { /* The file may already be absent. */ }\n',
  ).stdout,
  /no-empty-catch-without-reason|eslint\(no-empty\)/,
)

assert.match(
  lintFixture(
    'nested-control-flow.ts',
    'export function choose(first, second) { if (first) { useFirst() } else { if (second) useSecond() } }\n',
  ).stdout,
  /eslint\(no-lonely-if\)/,
)

const staticOnlyClass = lintFixture(
  'static-only-class.ts',
  'export class UserTools { static load() { return loadUser() } }\n',
)
assert.match(staticOnlyClass.stdout, /typescript\(no-extraneous-class\)/)
assert.doesNotMatch(
  staticOnlyClass.stdout + staticOnlyClass.stderr,
  /unicorn\(no-static-only-class\)/,
)

const decoratedStaticOnlyClass = lintFixture(
  'decorated-static-only-class.ts',
  'declare function service(value: unknown): any\n@service\nexport class UserTools { static load() { return loadUser() } }\n',
)
assert.doesNotMatch(
  decoratedStaticOnlyClass.stdout + decoratedStaticOnlyClass.stderr,
  /no-extraneous-class|no-static-only-class/,
)

assert.match(
  lintFixture(
    'focused-test.test.ts',
    'import {it, expect} from "vitest"\nit.only("works", () => expect(true).toBe(true))\n',
  ).stdout,
  /vitest\(no-focused-tests\)/,
)

assert.match(
  lintFixture(
    'non-null.ts',
    'declare const user: {name: string} | undefined\nexport const name = user!.name\n',
  ).stdout,
  /typescript\(no-non-null-assertion\)/,
)

assert.match(
  lintFixture(
    'too-many-parameters.ts',
    'export function combine(first, second, third, fourth, fifth) { return first + second + third + fourth + fifth }\n',
  ).stderr,
  /eslint\(max-params\)/,
)

assert.match(
  lintFixture(
    'mutable-export.ts',
    'export let currentUser = loadUser()\ncurrentUser = refreshUser()\n',
  ).stdout,
  /import\(no-mutable-exports\)/,
)

const promiseWrap = lintFixture(
  'promise-wrap.ts',
  'export const load = () => Promise.resolve().then(() => Promise.resolve(1))\n',
)
assert.match(promiseWrap.stdout, /unicorn\(no-useless-promise-resolve-reject\)/)
assert.doesNotMatch(promiseWrap.stdout + promiseWrap.stderr, /promise\(no-return-wrap\)/)

assert.match(
  lintFixture(
    'unmodified-loop.ts',
    'declare const done: boolean\nwhile (!done) { work() }\n',
  ).stderr,
  /eslint\(no-unmodified-loop-condition\)/,
)

const cycleA = join(repository, 'cycle-a.js')
const cycleB = join(repository, 'cycle-b.js')
writeFileSync(cycleA, 'import {b} from "./cycle-b.js"\nexport const a = b\n')
writeFileSync(cycleB, 'import {a} from "./cycle-a.js"\nexport const b = a\n')
assert.match(
  spawnSync(process.execPath, [runner, cycleA], {cwd: repository, encoding: 'utf8'}).stdout,
  /import\(no-cycle\)/,
)

const existingCycleA = join(repository, 'existing-cycle-a.js')
const existingCycleB = join(repository, 'existing-cycle-b.js')
writeFileSync(existingCycleA, 'import {b} from "./existing-cycle-b.js"\nexport const a = b\n')
writeFileSync(existingCycleB, 'import {a} from "./existing-cycle-a.js"\nexport const b = a\n')
execFileSync('/usr/bin/git', ['add', existingCycleA, existingCycleB], {cwd: repository})
execFileSync('/usr/bin/git', ['commit', '-qm', 'existing cycle fixture'], {cwd: repository})
writeFileSync(existingCycleA, 'import {b} from "./existing-cycle-b.js"\nexport const a = b + 1\n')
const unchangedCycleImport = spawnSync(process.execPath, [runner, existingCycleA], {
  cwd: repository,
  encoding: 'utf8',
})
assert.doesNotMatch(
  unchangedCycleImport.stdout + unchangedCycleImport.stderr,
  /import\(no-cycle\)/,
)

assert.match(
  lintFixture(
    'react-set-state-in-render.tsx',
    `import {useState} from 'react'
export function Example({condition}) {
  const [value, setValue] = useState(0)
  setValue(value + 1)
  return <div>{value}</div>
}
`,
  ).stdout,
  /react\(set-state-in-render\)/,
)

const commentFile = join(repository, 'comment.ts')
writeFileSync(commentFile, 'export const value = 1\n')
execFileSync('/usr/bin/git', ['add', 'comment.ts'], {cwd: repository})
execFileSync('/usr/bin/git', ['commit', '-qm', 'comment fixture'], {cwd: repository})
writeFileSync(commentFile, '// explain\nexport const value = 1\n')
const lintWithUsage = (usage) =>
  spawnSync(process.execPath, [runner, commentFile], {encoding: 'utf8', env: {...process.env, AGENTS_USAGE: usage}}).stderr
assert.match(lintWithUsage('strict'), /personal\(no-code-comment\)/)
assert.doesNotMatch(lintWithUsage('private'), /personal\(no-code-comment\)/)

console.log('check-oxlint: all cases passed')
