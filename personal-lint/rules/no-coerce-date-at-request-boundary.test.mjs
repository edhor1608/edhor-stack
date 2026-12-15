import { RuleTester } from 'eslint'
import rule from './no-coerce-date-at-request-boundary.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-coerce-date-at-request-boundary', rule, {
  valid: [
    'const payload = z.strictObject({ finishAt: z.iso.datetime() })',
    'const DatabaseModel = z.object({ createdAt: z.coerce.date() })',
    'const value = z.coerce.date().parse(input)',
  ],
  invalid: [
    {
      code: 'const route = { payload: z.object({ finishAt: z.coerce.date() }) }',
      errors: [{ messageId: 'coerceDate' }],
    },
    {
      code: 'const SyncPayloadSchema = z.object({ finishAt: z.coerce.date() })',
      errors: [{ messageId: 'coerceDate' }],
    },
    {
      code: 'const input = z.object({ finishAt: z.coerce.date() }); const route = { payload: input }',
      errors: [{ messageId: 'coerceDate' }],
    },
  ],
})

console.log('no-coerce-date-at-request-boundary: alle RuleTester-Fälle grün')
