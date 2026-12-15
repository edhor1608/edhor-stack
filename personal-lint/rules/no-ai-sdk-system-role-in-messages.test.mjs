import { RuleTester } from 'eslint'
import rule from './no-ai-sdk-system-role-in-messages.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-ai-sdk-system-role-in-messages', rule, {
  valid: [
    'const message = { role: "system", content: "x" }',
    'function toSystemMessage() { return { role: "system", content: "x" } }',
    'generateText({ system: "x", messages: [{ role: "user", content: "y" }] })',
  ],
  invalid: [
    {
      code: 'generateText({ messages: [{ role: "system", content: "x" }] })',
      errors: [{ messageId: 'systemInMessages' }],
    },
    {
      code: 'messages.push({ role: "system", content: "x" })',
      errors: [{ messageId: 'systemInMessages' }],
    },
  ],
})

console.log('no-ai-sdk-system-role-in-messages: alle RuleTester-Fälle grün')
