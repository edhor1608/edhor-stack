import { RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import rule from './no-fresh-fallback-in-hook-deps.mjs'

const tester = new RuleTester({
  languageOptions: { parser: tseslint.parser, ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-fresh-fallback-in-hook-deps', rule, {
  valid: [
    'const EMPTY = []; function Screen() { const consents = data?.docs ?? EMPTY; useEffect(() => {}, [consents]) }',
    'function Screen() { const consents = data?.docs ?? []; return consents.map(render) }',
    'const consents = data?.docs ?? []; function Screen() { useEffect(() => {}, [consents]) }',
  ],
  invalid: [
    {
      code: 'function Screen() { const consents = consentsData?.docs ?? []; useEffect(() => {}, [consents]) }',
      errors: [{ messageId: 'freshFallback' }],
    },
    {
      code: 'function Preferences() { const categories = data?.categories || {}; const toggle = React.useCallback(() => {}, [categories]) }',
      errors: [{ messageId: 'freshFallback' }],
    },
    {
      code: 'function useItems() { const list = data?.items ?? ([] as Item[]); return useMemo(() => sort(list), [list]) }',
      errors: [{ messageId: 'freshFallback' }],
    },
  ],
})

console.log('no-fresh-fallback-in-hook-deps: alle RuleTester-Fälle grün')
