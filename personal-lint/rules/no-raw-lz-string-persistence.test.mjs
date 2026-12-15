import { RuleTester } from 'eslint'
import rule from './no-raw-lz-string-persistence.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-raw-lz-string-persistence', rule, {
  valid: [
    "import { compress } from 'lz-string'; const bytes = compress(value)",
    "import { compressToUTF16 } from 'lz-string'; storage.set('x', compressToUTF16(value))",
  ],
  invalid: [
    {
      code: "import { compress } from 'lz-string'; storage.set('x', compress(value))",
      errors: [{ messageId: 'rawPersistence' }],
    },
    {
      code: "import { compress } from 'lz-string'; const persister = { serialize: value => compress(value) }",
      errors: [{ messageId: 'rawPersistence' }],
    },
  ],
})

console.log('no-raw-lz-string-persistence: alle RuleTester-Fälle grün')
