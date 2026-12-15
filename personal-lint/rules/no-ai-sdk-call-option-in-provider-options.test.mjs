import { RuleTester } from 'eslint'
import rule from './no-ai-sdk-call-option-in-provider-options.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-ai-sdk-call-option-in-provider-options', rule, {
  valid: [
    'generateText({ maxOutputTokens: 100, providerOptions: { openai: { reasoningEffort: "low" } } })',
    'const unrelated = { maxOutputTokens: 100 }',
  ],
  invalid: [
    {
      code: 'generateText({ providerOptions: { openai: { maxOutputTokens: 100 } } })',
      errors: [{ messageId: 'misplaced' }],
    },
  ],
})

console.log('no-ai-sdk-call-option-in-provider-options: alle RuleTester-Fälle grün')
