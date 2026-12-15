import { RuleTester } from 'eslint'
import rule from './require-validation-source-assertion.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('require-validation-source-assertion', rule, {
  valid: [
    "it('rejects invalid payload', () => { expect(res.statusCode).toBe(400); expect(res.result.validation.source).toBe('payload') })",
    "it('rejects an invalid id', () => { expect(res.statusCode).toBe(400) })",
    "it('rejects invalid payload', () => { expect(res.statusCode).toBe(422) })",
  ],
  invalid: [
    {
      code: "it('rejects invalid payload', () => { expect(res.statusCode).toBe(400) })",
      errors: [{ messageId: 'missingSource' }],
    },
    {
      code: "test('schema validation', function () { assert.equal(response.statusCode, 400) })",
      errors: [{ messageId: 'missingSource' }],
    },
  ],
})

console.log('require-validation-source-assertion: alle RuleTester-Fälle grün')
