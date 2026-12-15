import { RuleTester } from 'eslint'
import rule from './require-offset-datetime-in-tool-schema.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

const toolFile = '/repo/src/tools/schemas/schedule.ts'

tester.run('require-offset-datetime-in-tool-schema', rule, {
  valid: [
    { code: 'const fireAt = z.iso.datetime({ offset: true })', filename: toolFile },
    { code: 'const startAt = z.iso.datetime()', filename: '/repo/src/events/schema.ts' },
  ],
  invalid: [
    {
      code: 'const value = z.iso.datetime().describe("ISO 8601 date-time string")',
      filename: toolFile,
      errors: [{ messageId: 'missingOffset' }],
    },
    {
      code: 'const start = z.iso.datetime({ offset: true, local: true })',
      filename: toolFile,
      errors: [{ messageId: 'missingOffset' }],
    },
  ],
})

console.log('require-offset-datetime-in-tool-schema: all RuleTester cases passed')
