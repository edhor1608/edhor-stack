import { RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import rule from './no-zod-custom-without-check.mjs'

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-zod-custom-without-check', rule, {
  valid: [
    'const database = z.custom<IDatabase>((value) => value !== undefined)',
    'const trigger = z.custom<Trigger>(isTrigger, "invalid trigger")',
    'const value = custom()',
    'const value = schema.custom()',
  ],
  invalid: [
    { code: 'const context = z.object({ database: z.custom<IDatabase>() })', errors: [{ messageId: 'missingCheck' }] },
    { code: 'const trigger = z.custom()', errors: [{ messageId: 'missingCheck' }] },
  ],
})

console.log('no-zod-custom-without-check: alle RuleTester-Fälle grün')
