import {RuleTester} from 'eslint'
import rule from './no-commented-out-code.mjs'

const tester = new RuleTester({
  languageOptions: {ecmaVersion: 'latest', sourceType: 'module'},
})

tester.run('no-commented-out-code', rule, {
  valid: [
    '// return to the previous value\nconst value = 1',
    '// if the request fails, return null\nconst value = 1',
    '// First sentence.\n// Second sentence.\nconst value = 1',
    '// TODO: remove with PROJ-123\nconst value = 1',
    '// eslint-disable-next-line no-console -- CLI output\nconsole.log(value)',
    '/**\n * @example\n * const configured = createConfig()\n */\nconst value = 1',
  ],
  invalid: [
    {
      code: '// const oldValue = loadValue()\nconst value = 1',
      errors: [{messageId: 'commentedOut'}],
    },
    {
      code: '// await publishEvent("event")\nconst value = 1',
      errors: [{messageId: 'commentedOut'}],
    },
    {
      code: '// if (enabled) {\n//   runTask()\n// }\nconst value = 1',
      errors: [{messageId: 'commentedOut'}],
    },
    {
      code: '/*\nfunction oldHandler() {\n  return null\n}\n*/\nconst value = 1',
      errors: [{messageId: 'commentedOut'}],
    },
  ],
})

console.log('no-commented-out-code: alle RuleTester-Fälle grün')
