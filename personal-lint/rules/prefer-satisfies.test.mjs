// Selbst-Check für die Rule: node rules/prefer-satisfies.test.mjs
import { RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import rule from './prefer-satisfies.mjs'

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
})

tester.run('prefer-satisfies', rule, {
  valid: [
    // schon satisfies
    'const a = { h: "x" } satisfies Cfg',
    'const a = [1, 2] satisfies number[]',
    // as const ist genau das Gewollte — darf nie flaggen
    'const a = { h: "x" } as const',
    'const a = [1, 2] as const',
    'const a = { h: "x", n: { deep: 1 } } as const',
    // bewusste Escape-Hatches
    'const a = { h: "x" } as any',
    'const a = { h: "x" } as unknown',
    // Cast auf etwas, das kein Literal ist → nichts zu satisfien
    'const a = q as Cfg',
    'const a = fn() as Cfg',
    'const a = "str" as Cfg',
    // reine Annotation ist nicht Sache dieser Rule
    'const a: Cfg = { h: "x" }',
  ],
  invalid: [
    {
      code: 'const a = { h: "x" } as Cfg',
      errors: [{ messageId: 'preferSatisfies' }],
    },
    {
      code: 'const a = [1, 2] as number[]',
      errors: [{ messageId: 'preferSatisfies' }],
    },
    // leeres Literal castet man auch nicht
    {
      code: 'const a = {} as Cfg',
      errors: [{ messageId: 'preferSatisfies' }],
    },
    // as const INNEN, äußerer Cast bleibt falsch
    {
      code: 'const a = { h: "x" } as const as Cfg',
      errors: [{ messageId: 'preferSatisfies' }],
    },
    // in Argument-Position
    {
      code: 'send({ h: "x" } as Cfg)',
      errors: [{ messageId: 'preferSatisfies' }],
    },
    // Generic-Type wird in der Message mitgegeben
    {
      code: 'const a = { h: "x" } as Record<string, string>',
      errors: [{ messageId: 'preferSatisfies' }],
    },
  ],
})

console.log('prefer-satisfies: alle RuleTester-Fälle grün')
