import { RuleTester } from 'eslint'
import rule from './require-explicit-zod-object-mode-at-boundary.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('require-explicit-zod-object-mode-at-boundary', rule, {
  valid: [
    'const route = { payload: z.strictObject({ name: z.string() }) }',
    'const route = { query: z.looseObject({ top: z.number() }) }',
    'const route = { params: z.object({ id: z.string() }) }',
    'const payload = z.object({ id: z.string() }); const { payload: body } = request',
    'const route = { query: z.object({ a: z.string() }).strict() }',
    'const input = base.extend({ query: z.object({ a: z.string() }) })',
    'const message = z.strictObject({ type: z.literal("x"), payload: z.object({ id: z.string() }) })',
  ],
  invalid: [
    {
      code: 'const route = { payload: z.object({ name: z.string() }).nullable() }',
      errors: [{ messageId: 'implicitMode' }],
    },
    {
      code: 'const updateSchema = z.object({ name: z.string() }); const create = { payload: updateSchema }; const update = { payload: updateSchema }',
      errors: [{ messageId: 'implicitMode' }],
    },
  ],
})

console.log('require-explicit-zod-object-mode-at-boundary: alle RuleTester-Fälle grün')
