import { RuleTester } from 'eslint'
import rule from './no-zod-default-in-update-schema.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-zod-default-in-update-schema', rule, {
  valid: [
    'const createEntitlementSchema = z.object({ active: z.boolean().default(true) })',
    'const updateEntitlementSchema = z.object({ active: z.boolean().optional() })',
    'const updateEventSchema = z.object({ name: z.string().optional() }); load().catch(handle)',
    'const updateSchema = z.object({ items: z.array(item).optional() }); const list = items.default',
    'const tool = { inputSchema: z.object({ limit: z.number().int().optional() }) }',
    'const fields = { [inputSchema]: z.boolean().default(true) }',
    'const Base = z.object({ name: z.string() }); const UpdateEventSchema = Base.partial()',
    'const Base = z.object({ active: z.boolean().default(false) }); const CreateSchema = Base.partial()',
    'const createSchema = z.object({ a: z.string().default("x") }); const updateSchema = z.object({ b: z.string() }).partial()',
    { code: 'const inputSchema = z.object({ maxUsage: z.int().default(1) })', filename: '/repo/test/unit/builders.spec.ts' },
  ],
  invalid: [
    {
      code: 'const Resource = z.object({ active: z.boolean().default(false).optional() }); const CreateEntitlementSchema = Resource.pick({ active: true }); const UpdateEntitlementSchema = CreateEntitlementSchema.partial()',
      errors: [{ messageId: 'partialKeepsDefault' }],
    },
    {
      code: 'const updateEventSchema = z.object({ status: statusSchema.default("a") }).partial()',
      errors: [{ messageId: 'defaultInUpdate' }],
    },
    {
      code: 'const patchEventBody = z.object({ active: z.boolean().default(true) })',
      errors: [{ messageId: 'defaultInUpdate' }],
    },
    {
      code: 'const updateEntitlementSchema = z.object({ active: z.boolean().default(false) })',
      errors: [{ messageId: 'defaultInUpdate' }],
    },
    {
      code: 'const couponUpdateSchema = z.object({ maxUsage: z.number().prefault(1) })',
      errors: [{ messageId: 'defaultInUpdate' }],
    },
    {
      code: 'const tool = { inputSchema: z.object({ sendMail: z.boolean().default(true) }) }',
      errors: [{ messageId: 'defaultInUpdate' }],
    },
    {
      code: 'const updateEventSchema = z.object({ status: z.enum(["a", "b"]).catch("a") })',
      errors: [{ messageId: 'defaultInUpdate' }],
    },
  ],
})

console.log('no-zod-default-in-update-schema: alle RuleTester-Fälle grün')
