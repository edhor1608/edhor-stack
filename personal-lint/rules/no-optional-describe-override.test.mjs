import { RuleTester } from 'eslint'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import rule from './no-optional-describe-override.mjs'

const dir = mkdtempSync(join(tmpdir(), 'optional-describe-'))
writeFileSync(join(dir, 'meta.ts'), 'export const colorSchema = z.string().meta({ description: "Hex color" })\n')
writeFileSync(
  join(dir, 'shared.ts'),
  'export const dateTimeSchema = z.iso\n  .datetime({ offset: true })\n  .describe("ISO 8601 with offset")\n\nexport const idSchema = z.string()\n\nexport const settingsSchema = z.object({\n  enabled: z.boolean().describe("On"),\n})\n',
)
const filename = join(dir, 'event.ts')

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-optional-describe-override', rule, {
  valid: [
    { code: 'const start = z.string().optional().describe("Start of the event")', filename },
    { code: 'const shared = z.string().describe("Shared"); const start = shared.nullish().describe("Start")', filename },
    { code: 'const plain = z.string(); const start = plain.optional().describe("Start")', filename },
    { code: 'const settings = z.object({ enabled: z.boolean().describe("On") }); const s = settings.optional().describe("Settings")', filename },
    { code: 'import { settingsSchema } from "./shared"; const s = settingsSchema.optional().describe("Settings")', filename },
    { code: 'import { idSchema } from "./shared"; const id = idSchema.optional().describe("Event id")', filename },
    { code: 'import { dateTimeSchema } from "@acme/common/shared"; const start = dateTimeSchema.optional().describe("Start")', filename },
    { code: 'import { dateTimeSchema } from "./shared"; const start = dateTimeSchema.optional()', filename },
    { code: 'import { dateTimeSchema } from "./shared"; const start = dateTimeSchema.nullable().optional().describe("Start")', filename },
    { code: 'import { dateTimeSchema } from "./shared"; const start = dateTimeSchema.nullish().optional().describe("Start")', filename },
    { code: 'import { dateTimeSchema } from "shared"; const start = dateTimeSchema.optional().describe("Start")', filename },
    { code: 'const shared = z.string().describe("Shared"); const name = shared.min(1).describe("Name")', filename },
  ],
  invalid: [
    {
      code: 'import { colorSchema } from "./meta.js"; const color = colorSchema.optional().describe("Background")',
      filename,
      errors: [{ messageId: 'override' }],
    },
    {
      code: 'import { dateTimeSchema } from "./shared"; const sellStart = dateTimeSchema.optional().describe("When sales start")',
      filename,
      errors: [{ messageId: 'override' }],
    },
    {
      code: 'const shared = z.string().describe("Shared"); const end = shared.min(1).optional().meta({ description: "End" })',
      filename,
      errors: [{ messageId: 'override' }],
    },
    {
      code: 'const shared = z.string().describe("Shared"); const color = shared.default("#000").optional().describe("Color")',
      filename,
      errors: [{ messageId: 'override' }],
    },
    {
      code: 'const end = shared.optional().describe("End"); const shared = z.string().describe("Shared")',
      filename,
      errors: [{ messageId: 'override' }],
    },
  ],
})

console.log('no-optional-describe-override: alle RuleTester-Fälle grün')
