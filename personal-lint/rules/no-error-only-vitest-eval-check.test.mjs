import { RuleTester } from 'eslint'
import rule from './no-error-only-vitest-eval-check.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-error-only-vitest-eval-check', rule, {
  valid: [
    "import { toolCalls } from 'vitest-evals'; toolCalls(result).filter(call => call.status !== 'ok')",
    "const failed = values.filter(value => value.status === 'error')",
  ],
  invalid: [
    {
      code: "import { toolCalls } from 'vitest-evals'; toolCalls(result).filter(call => call.status === 'error')",
      errors: [{ messageId: 'errorOnly' }],
    },
  ],
})

console.log('no-error-only-vitest-eval-check: alle RuleTester-Fälle grün')
