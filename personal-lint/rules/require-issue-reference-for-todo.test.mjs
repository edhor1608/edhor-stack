import {RuleTester} from 'eslint'
import rule from './require-issue-reference-for-todo.mjs'

const tester = new RuleTester({
  languageOptions: {ecmaVersion: 'latest', sourceType: 'module'},
})

tester.run('require-issue-reference-for-todo', rule, {
  valid: [
    '// TODO: remove with PROJ-123\nconst value = 1',
    '// FIXME: https://github.com/example/project/issues/123\nconst value = 1',
    '// TODO: tracked in #123\nconst value = 1',
    '// @ts-expect-error [TS2322] FIXME: strict migration\nconst value = legacy',
    '// ordinary comment\nconst value = 1',
  ],
  invalid: [
    {
      code: '// TODO: clean this up later\nconst value = 1',
      errors: [{messageId: 'missingReference'}],
    },
    {
      code: '// FIXME\nconst value = 1',
      errors: [{messageId: 'missingReference'}],
    },
  ],
})

console.log('require-issue-reference-for-todo: alle RuleTester-Fälle grün')
