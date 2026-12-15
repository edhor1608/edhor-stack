import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {
  changedLinesForFile,
  diagnosticTouchesChangedLine,
  parseChangedLines,
} from '../check-type-aware.mjs'

assert.deepEqual(
  [...parseChangedLines('@@ -2,2 +2,3 @@\n-old\n+new\n@@ -9 +10,0 @@\n-old')],
  [2, 3, 4],
)
assert.equal(
  diagnosticTouchesChangedLine(
    {labels: [{span: {line: 4}}, {span: {line: 8}}]},
    new Set([4]),
  ),
  true,
)
assert.equal(
  diagnosticTouchesChangedLine({labels: [{span: {line: 8}}]}, new Set([4])),
  false,
)
assert.equal(
  diagnosticTouchesChangedLine(
    {labels: [{span: {line: 2, offset: 2, length: 12}}]},
    new Set([3]),
    'x\nfirst\nsecond\n',
  ),
  true,
)
assert.equal(diagnosticTouchesChangedLine({labels: []}, null), true)

const repository = mkdtempSync(join(tmpdir(), 'personal-lint-type-aware-'))
process.on('exit', () => rmSync(repository, {recursive: true, force: true}))
const runner = fileURLToPath(new URL('../check-type-aware.mjs', import.meta.url))
execFileSync('/usr/bin/git', ['init', '-q'], {cwd: repository})
execFileSync('/usr/bin/git', ['config', 'user.email', 'personal-lint@example.invalid'], {cwd: repository})
execFileSync('/usr/bin/git', ['config', 'user.name', 'personal-lint'], {cwd: repository})
const tracked = join(repository, 'tracked.ts')
writeFileSync(join(repository, 'tsconfig.json'), '{"compilerOptions":{"target":"ES2022"}}\n')
writeFileSync(tracked, 'const first = 1\nvoid Promise.resolve()\n')
execFileSync('/usr/bin/git', ['add', 'tracked.ts', 'tsconfig.json'], {cwd: repository})
execFileSync('/usr/bin/git', ['commit', '-qm', 'fixture'], {cwd: repository})
writeFileSync(tracked, 'const first = 1\nPromise.resolve()\n')
assert.deepEqual([...changedLinesForFile(tracked)], [2])
assert.match(
  execFileSync(process.execPath, [runner, tracked], {cwd: repository, encoding: 'utf8'}),
  /typescript\(no-floating-promises\)/,
)

execFileSync('/usr/bin/git', ['add', 'tracked.ts'], {cwd: repository})
execFileSync('/usr/bin/git', ['commit', '-qm', 'existing diagnostic'], {cwd: repository})
writeFileSync(tracked, 'const first = 2\nPromise.resolve()\n')
assert.equal(
  execFileSync(process.execPath, [runner, tracked], {cwd: repository, encoding: 'utf8'}),
  '',
)

const untracked = join(repository, 'untracked.ts')
writeFileSync(untracked, 'void Promise.resolve()\n')
assert.equal(changedLinesForFile(untracked), null)

const nullishFallback = join(repository, 'nullish-fallback.ts')
writeFileSync(
  nullishFallback,
  'declare const count: number | undefined\nexport const fallback = count || 0\n',
)
assert.match(
  execFileSync(process.execPath, [runner, nullishFallback], {
    cwd: repository,
    encoding: 'utf8',
  }),
  /typescript\(prefer-nullish-coalescing\)/,
)

const strictBoolean = join(repository, 'strict-boolean.ts')
writeFileSync(
  strictBoolean,
  'declare const count: number\nexport const value = count ? "some" : "none"\n',
)
assert.match(
  execFileSync(process.execPath, [runner, strictBoolean], {
    cwd: repository,
    encoding: 'utf8',
  }),
  /typescript\(strict-boolean-expressions\)/,
)

const unnecessaryCondition = join(repository, 'unnecessary-condition.ts')
writeFileSync(
  unnecessaryCondition,
  'declare const enabled: true\nexport const value = enabled ? "on" : "off"\n',
)
assert.match(
  execFileSync(process.execPath, [runner, unnecessaryCondition], {
    cwd: repository,
    encoding: 'utf8',
  }),
  /typescript\(no-unnecessary-condition\)/,
)

const justifiedAssertion = join(repository, 'justified-assertion.ts')
writeFileSync(
  justifiedAssertion,
  'declare const value: unknown\n// SAFETY: the caller validates this value with UserSchema.\nexport const user = value as {id: string}\n',
)
assert.equal(
  execFileSync(process.execPath, [runner, justifiedAssertion], {
    cwd: repository,
    encoding: 'utf8',
  }),
  '',
)

console.log('check-type-aware: alle Fälle grün')
