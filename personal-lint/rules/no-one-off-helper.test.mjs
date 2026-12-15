// Selbst-Check für die Rule: node rules/no-one-off-helper.test.mjs
import { RuleTester } from 'eslint'
import rule from './no-one-off-helper.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-one-off-helper', rule, {
  valid: [
    // zweimal benutzt
    'function f(a) { return a * 2 } f(1); f(2)',
    'const f = (a) => a * 2; f(1); f(2)',
    // exportiert (Nutzung woanders unbekannt)
    'export function f(a) { return a * 2 } f(1)',
    'export const f = (a) => a * 2; f(1)',
    'function f(a) { return a * 2 } f(1); export { f }',
    'function f(a) { return a * 2 } f(1); export default f',
    // PascalCase = Komponente
    'const Header = () => "x"; use(Header)',
    // nie benutzt (Job von no-unused-vars, nicht dieser Rule)
    'function f(a) { return a * 2 }',
    // spezifischere no-pass-through-wrapper-Rule besitzt diesen Fall
    'function loadUser(id) { return repository.loadUser(id) } loadUser(userId)',
    // zu groß → Name ist Struktur
    `function f(a) {${'\n  a += 1'.repeat(20)}\n  return a\n} f(1)`,
  ],
  invalid: [
    {
      code: 'function f(a) { return a * 2 } f(1)',
      errors: [{ messageId: 'oneOff' }],
    },
    {
      code: 'const f = (a) => a * 2; f(1)',
      errors: [{ messageId: 'oneOff' }],
    },
    {
      code: 'const f = function (a) { return a * 2 }; f(1)',
      errors: [{ messageId: 'oneOff' }],
    },
    // als Callback übergeben zählt auch als einmalige Nutzung
    {
      code: 'const double = (a) => a * 2; xs.map(double)',
      errors: [{ messageId: 'oneOff' }],
    },
    // Rekursion zählt nicht als Nutzung
    {
      code: 'function f(a) { return a > 0 ? f(a - 1) : a } f(9)',
      errors: [{ messageId: 'oneOff' }],
    },
  ],
})

console.log('no-one-off-helper: alle RuleTester-Fälle grün')
