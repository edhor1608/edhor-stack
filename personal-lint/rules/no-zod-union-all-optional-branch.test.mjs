import { RuleTester } from 'eslint'
import rule from './no-zod-union-all-optional-branch.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-zod-union-all-optional-branch', rule, {
  valid: [
    'z.union([z.object({ variant: z.literal("age"), minimumAge: z.number() }), z.object({ name: z.string().optional() })])',
    'z.union([z.strictObject({ name: z.string().optional() }), z.object({ variant: z.string() })])',
    'z.union([z.object({ items: z.array(z.string().optional()) }), z.object({ variant: z.string() })])',
  ],
  invalid: [
    {
      code: 'z.union([z.object({ name: z.string().optional(), active: z.boolean().default(true).describe("x") }), z.object({ variant: z.string(), minimumAge: z.number() })])',
      errors: [{ messageId: 'swallowingBranch' }],
    },
  ],
})

console.log('no-zod-union-all-optional-branch: alle RuleTester-Fälle grün')
