// Selbst-Check für die Rule: node rules/prefer-as-const-object.test.mjs
import { RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import rule from './prefer-as-const-object.mjs'

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
})

tester.run('prefer-as-const-object', rule, {
  valid: [
    // hat schon as const
    'const METHODS = { get: "GET" } as const',
    'export const METHODS = { get: "GET" } as const',
    'const LIST = [1, 2] as const',
    // Absicht anders erklärt: Annotation oder satisfies
    'const METHODS: Methods = { get: "GET" }',
    'const METHODS = { get: "GET" } satisfies Methods',
    // nicht ausschließlich Literale → as const bringt nichts
    'export const CONFIG = { handler: doThing }',
    'export const CONFIG = { url: `${base}/x` }',
    'export const CONFIG = { ...defaults, a: 1 }',
    'export const CONFIG = { get val() { return 1 } }',
    'export const CONFIG = { [key]: 1 }',
    // keine Tabelle: weder exportiert noch UPPER_CASE
    'const methods = { get: "GET" }',
    'const localThing = { a: 1 }',
    // nicht auf Modul-Ebene
    'function f() { const METHODS = { get: "GET" }; return METHODS }',
    'if (x) { const METHODS = { get: "GET" } }',
    // let/var werden neu zugewiesen
    'export let METHODS = { get: "GET" }',
    'var METHODS = { get: "GET" }',
    // kein Objekt-/Array-Literal
    'export const NAME = "x"',
    'export const COUNT = 42',
    // leeres Literal: nichts zu verengen
    'export const EMPTY = {}',
    'export const NONE = []',
  ],
  invalid: [
    {
      code: 'const METHODS = { get: "GET", post: "POST" }',
      errors: [{ messageId: 'missingAsConst' }],
    },
    // exportiert reicht, auch camelCase
    {
      code: 'export const routes = { home: "/" }',
      errors: [{ messageId: 'missingAsConst' }],
    },
    {
      code: 'export const LEVELS = [1, 2, 3]',
      errors: [{ messageId: 'missingAsConst' }],
    },
    // verschachtelte Literale sind weiterhin Literale
    {
      code: 'export const CFG = { a: { b: "x" }, c: [1, 2] }',
      errors: [{ messageId: 'missingAsConst' }],
    },
    // negative Zahl ist UnaryExpression über Literal
    {
      code: 'export const BOUNDS = { min: -1, max: 1 }',
      errors: [{ messageId: 'missingAsConst' }],
    },
    // Template ohne ${} ist ein Literal
    {
      code: 'export const T = { greet: `hi` }',
      errors: [{ messageId: 'missingAsConst' }],
    },
    // mehrere Declaratoren in einer Deklaration
    {
      code: 'export const A = { a: 1 }, B = { b: 2 }',
      errors: [{ messageId: 'missingAsConst' }, { messageId: 'missingAsConst' }],
    },
  ],
})

console.log('prefer-as-const-object: alle RuleTester-Fälle grün')
