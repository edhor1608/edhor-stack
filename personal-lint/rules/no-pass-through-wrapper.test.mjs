import {RuleTester} from 'eslint'
import rule from './no-pass-through-wrapper.mjs'

const tester = new RuleTester({
  languageOptions: {ecmaVersion: 'latest', sourceType: 'module'},
})

tester.run('no-pass-through-wrapper', rule, {
  valid: [
    'export function loadUser(id) { return repository.loadUser(id) }',
    'function loadUser(id) { return repository.loadUser(id) } export {loadUser}',
    'function normalizeAndLoad(id) { return repository.loadUser(id.trim()) }',
    'function loadWithContext(id) { return repository.loadUser(id, context) }',
    'const onClick = () => selectUser(userId)',
    'const parseUser = (input) => ({...decodeUser(input), source: "api"})',
    'const api = { loadUser(id) { return repository.loadUser(id) } }',
  ],
  invalid: [
    {
      code: 'function loadUser(id) { return repository.loadUser(id) }',
      errors: [{messageId: 'passThrough'}],
    },
    {
      code: 'const loadUser = (id) => repository.loadUser(id)',
      errors: [{messageId: 'passThrough'}],
    },
    {
      code: 'const loadUser = async (id) => await repository.loadUser(id)',
      errors: [{messageId: 'passThrough'}],
    },
    {
      code: 'function publish(...events) { return bus.publish(...events) }',
      errors: [{messageId: 'passThrough'}],
    },
  ],
})

console.log('no-pass-through-wrapper: alle RuleTester-Fälle grün')
