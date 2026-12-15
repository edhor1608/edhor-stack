import {RuleTester} from 'eslint'
import rule from './no-unlimited-lint-disable.mjs'

const tester = new RuleTester({
  languageOptions: {ecmaVersion: 'latest', sourceType: 'module'},
})

tester.run('no-unlimited-lint-disable', rule, {
  valid: [
    '// eslint-disable-next-line no-console -- CLI output\nconsole.log(value)',
    'console.log(value) // oxlint-disable-line no-console -- CLI output',
    '// eslint-enable no-console\nconsole.log(value)',
  ],
  invalid: [
    {
      code: '/* eslint-disable no-console -- generated adapter */\nconsole.log(value)',
      errors: [{messageId: 'fileWide'}],
    },
    {
      code: '// oxlint-disable-next-line -- generated adapter\nconsole.log(value)',
      errors: [{messageId: 'missingRules'}],
    },
  ],
})

console.log('no-unlimited-lint-disable: alle RuleTester-Fälle grün')
