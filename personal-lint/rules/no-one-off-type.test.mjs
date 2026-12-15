// Selbst-Check für die Rule: node rules/no-one-off-type.test.mjs
import { RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import rule from './no-one-off-type.mjs'

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    ecmaVersion: 'latest',
    sourceType: 'module',
  },
})

tester.run('no-one-off-type', rule, {
  valid: [
    // zweimal benutzt
    'type U = { id: string }; declare const a: U; declare const b: U',
    'interface U { id: string }; declare const a: U; declare const b: U',
    // exportiert (Nutzung woanders unbekannt)
    'export type U = { id: string }; declare const a: U',
    'export interface U { id: string }; declare const a: U',
    'type U = { id: string }; declare const a: U; export type { U }',
    'type U = { id: string }; declare const a: U; export { U }',
    // Interface-Merging
    'interface U { id: string }; interface U { name: string }; declare const a: U',
    // nie benutzt (Job von no-unused-vars)
    'type U = { id: string }',
    // zu groß → benannt ist besser als inline
    `type U = {${'\n  a: string'.repeat(20)}\n}; declare const a: U`,
  ],
  invalid: [
    {
      code: 'type U = { id: string }; declare const a: U',
      errors: [{ messageId: 'oneOff' }],
    },
    {
      code: 'interface U { id: string }; declare const a: U',
      errors: [{ messageId: 'oneOff' }],
    },
    // Nutzung in Funktionssignatur
    {
      code: 'type Props = { id: string }; function render(p: Props) { return p.id }; render({ id: "x" })',
      errors: [{ messageId: 'oneOff' }],
    },
    // Nutzung in Generic
    {
      code: 'type U = { id: string }; declare const xs: Array<U>',
      errors: [{ messageId: 'oneOff' }],
    },
    // rekursiver Type: Selbstreferenz zählt nicht
    {
      code: 'type Tree = { children: Tree[] }; declare const t: Tree',
      errors: [{ messageId: 'oneOff' }],
    },
  ],
})

console.log('no-one-off-type: alle RuleTester-Fälle grün')
