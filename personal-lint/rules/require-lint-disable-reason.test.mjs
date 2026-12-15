import {RuleTester} from 'eslint'
import rule from './require-lint-disable-reason.mjs'

const tester = new RuleTester({
  languageOptions: {ecmaVersion: 'latest', sourceType: 'module'},
})

tester.run('require-lint-disable-reason', rule, {
  valid: [
    '// eslint-disable-next-line no-console -- CLI output\nconsole.log(value)',
    'console.log(value) // oxlint-disable-line no-console -- CLI output',
    '// ordinary comment\nconsole.log(value)',
  ],
  invalid: [
    {
      code: '// eslint-disable-next-line no-console\nconsole.log(value)',
      errors: [{messageId: 'missingReason'}],
    },
    {
      code: 'console.log(value) // oxlint-disable-line no-console --',
      errors: [{messageId: 'missingReason'}],
    },
  ],
})

console.log('require-lint-disable-reason: alle RuleTester-Fälle grün')
