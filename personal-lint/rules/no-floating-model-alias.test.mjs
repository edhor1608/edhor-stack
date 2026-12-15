import { RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import rule from './no-floating-model-alias.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-floating-model-alias', rule, {
  valid: [
    'const model = "gemini-2.5-flash"',
    'const model = "claude-sonnet-5-5"',
    'const tag = "docker-image-latest"',
    'const tag = "mongo4-latest"',
    'const notes = "gemini-latest-release-notes"',
    `const url = \`\${base}/gemini-flash-latest\``,
  ],
  invalid: [
    { code: 'const model = "gemini-flash-latest"', errors: [{ messageId: 'floatingAlias' }] },
    { code: 'const ids = ["gemini-2.5-flash", "gemini-pro-latest"]', errors: [{ messageId: 'floatingAlias' }] },
    { code: 'vertex(`claude-sonnet-latest`)', errors: [{ messageId: 'floatingAlias' }] },
  ],
})

new RuleTester({
  languageOptions: { parser: tseslint.parser, ecmaVersion: 'latest', sourceType: 'module' },
}).run('no-floating-model-alias (TypeScript)', rule, {
  valid: [`type Alias = \`gemini-\${string}-latest\``],
  invalid: [{ code: 'const model: string = "gemini-pro-latest"', errors: [{ messageId: 'floatingAlias' }] }],
})

console.log('no-floating-model-alias: alle RuleTester-Fälle grün')
