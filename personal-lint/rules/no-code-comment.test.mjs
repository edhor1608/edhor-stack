import {RuleTester} from 'eslint'
import rule from './no-code-comment.mjs'

const tester = new RuleTester({
  languageOptions: {ecmaVersion: 'latest', sourceType: 'module'},
})

tester.run('no-code-comment', rule, {
  valid: [
    'const value = 1',
    '// eslint-disable-next-line no-console -- CLI output\nconsole.log(value)',
    '/* eslint-disable max-lines -- generated table */\nconst value = 1',
    '// oxlint-disable-next-line no-unused-vars -- kept for the public API\nconst value = 1',
    '// @ts-expect-error the SDK types miss the beta field\nconst value = 1',
    '/** @vitest-environment jsdom */\nconst value = 1',
    'const value = /* @__PURE__ */ create()',
    '// prettier-ignore\nconst matrix = [1,0,0]',
  ],
  invalid: [
    {code: '// keep the stored value\nconst value = 1', errors: [{messageId: 'comment'}]},
    {code: 'const value = 1 // seconds', errors: [{messageId: 'comment'}]},
    {code: '/**\n * Loads the event.\n */\nfunction load() {}', errors: [{messageId: 'comment'}]},
    {code: '// SAFETY: the route validated it\nconst value = input', errors: [{messageId: 'comment'}]},
    {code: '// ponytail: heuristic parser\nconst value = 1', errors: [{messageId: 'comment'}]},
  ],
})

console.log('no-code-comment: alle RuleTester-Fälle grün')
