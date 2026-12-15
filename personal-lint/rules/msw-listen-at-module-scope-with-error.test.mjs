import { RuleTester } from 'eslint'
import rule from './msw-listen-at-module-scope-with-error.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

const evalFile = '/repo/test/eval/setup.ts'
const imports = 'import { setupServer } from "msw/node"; const server = setupServer();'

tester.run('msw-listen-at-module-scope-with-error', rule, {
  valid: [
    { code: `${imports} server.listen({ onUnhandledRequest: "error" })`, filename: evalFile },
    {
      code: `${imports} beforeAll(() => server.listen({ onUnhandledRequest: "error" }))`,
      filename: '/repo/test/unit/manager.spec.ts',
    },
    { code: 'const app = createServer(); app.listen()', filename: evalFile },
  ],
  invalid: [
    {
      code: `${imports} server.listen({ onUnhandledRequest(request, print) { if (allowed(request)) return; print.error() } })`,
      filename: evalFile,
      errors: [{ messageId: 'unhandledRequest' }],
    },
    {
      code: `${imports} beforeAll(() => server.listen({ onUnhandledRequest: "error" }))`,
      filename: '/repo/agents/test/unit/grounding.spec.ts',
      errors: [{ messageId: 'moduleScope' }],
    },
    {
      code: `${imports} beforeAll(() => { server.listen() })`,
      filename: '/repo/test/unit/manager.spec.ts',
      errors: [{ messageId: 'unhandledRequest' }],
    },
  ],
})

console.log('msw-listen-at-module-scope-with-error: all RuleTester cases passed')
