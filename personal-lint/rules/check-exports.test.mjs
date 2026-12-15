import assert from 'node:assert/strict'
import {execFileSync, spawnSync} from 'node:child_process'
import {mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {classifyExports, isTestFile, namedExports} from '../check-exports.mjs'

const root = mkdtempSync(join(tmpdir(), 'personal-lint-exports-'))
process.on('exit', () => rmSync(root, {recursive: true, force: true}))
mkdirSync(join(root, 'src'), {recursive: true})
mkdirSync(join(root, 'tests'), {recursive: true})

const source = join(root, 'src', 'value.ts')
writeFileSync(source, 'export const testedOnly = 1\nexport const unused = 2\n')
writeFileSync(join(root, 'tests', 'value.test.ts'), "import {testedOnly} from '../src/value'\n")

assert.deepEqual(namedExports(source), ['testedOnly', 'unused'])
assert.equal(isTestFile('tests/value.test.ts'), true)
assert.deepEqual(classifyExports(root, source), [
  {kind: 'test-only', name: 'testedOnly'},
  {kind: 'unused', name: 'unused'},
])

writeFileSync(join(root, 'src', 'consumer.ts'), "import {testedOnly} from './value'\n")
assert.deepEqual(classifyExports(root, source), [{kind: 'unused', name: 'unused'}])

const entrypoint = join(root, 'src', 'index.ts')
writeFileSync(entrypoint, 'export const publicValue = 1\n')
assert.deepEqual(classifyExports(root, entrypoint), [])

const hookRoot = mkdtempSync(join(tmpdir(), 'personal-lint-export-hook-'))
process.on('exit', () => rmSync(hookRoot, {recursive: true, force: true}))
const hookHome = join(hookRoot, 'home')
const repository = join(hookRoot, 'repository')
mkdirSync(join(hookHome, '.agents'), {recursive: true})
mkdirSync(join(repository, 'src'), {recursive: true})
mkdirSync(join(repository, 'tests'), {recursive: true})
symlinkSync(fileURLToPath(new URL('../', import.meta.url)), join(hookHome, '.agents', 'personal-lint'))

const hookSource = join(repository, 'src', 'value.ts')
writeFileSync(hookSource, 'export const testedOnly = 1\n')
writeFileSync(join(repository, 'tests', 'value.test.ts'), "import {testedOnly} from '../src/value'\n")
writeFileSync(join(repository, 'tsconfig.json'), '{"compilerOptions":{"target":"ES2022"}}\n')
execFileSync('/usr/bin/git', ['init', '-q'], {cwd: repository})
execFileSync('/usr/bin/git', ['config', 'user.email', 'personal-lint@example.invalid'], {cwd: repository})
execFileSync('/usr/bin/git', ['config', 'user.name', 'personal-lint'], {cwd: repository})
execFileSync('/usr/bin/git', ['add', '.'], {cwd: repository})
execFileSync('/usr/bin/git', ['commit', '-qm', 'fixture'], {cwd: repository})

const lintFiles = fileURLToPath(new URL('../lint-files.sh', import.meta.url))
const environment = {...process.env, HOME: hookHome}
const warning = spawnSync(lintFiles, [hookSource], {cwd: repository, env: environment, encoding: 'utf8'})
assert.equal(warning.stdout, '')
assert.match(warning.stderr, /warning personal\/test-only-export/)

writeFileSync(join(repository, 'src', 'consumer.ts'), "import {testedOnly} from './value'\n")
const productionUse = spawnSync(lintFiles, [hookSource], {
  cwd: repository,
  env: environment,
  encoding: 'utf8',
})
assert.doesNotMatch(productionUse.stderr, /personal\/test-only-export/)

writeFileSync(hookSource, 'export const testedOnly = 1\nexport const unused = 2\n')
const unused = spawnSync(lintFiles, [hookSource], {cwd: repository, env: environment, encoding: 'utf8'})
assert.match(unused.stdout, /personal\/unused-export/)

console.log('check-exports: alle Fälle grün')
