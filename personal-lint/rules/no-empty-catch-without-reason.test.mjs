import {RuleTester} from 'eslint'
import rule from './no-empty-catch-without-reason.mjs'

const tester = new RuleTester({
  languageOptions: {ecmaVersion: 'latest', sourceType: 'module'},
})

tester.run('no-empty-catch-without-reason', rule, {
  valid: [
    'try { removeTemporaryFile() } catch { /* The file may already be absent. */ }',
    'try { removeTemporaryFile() } catch { // The file may already be absent.\n}',
    'try { work() } catch (error) { report(error) }',
    'try { work() } finally { cleanup() }',
  ],
  invalid: [
    {
      code: 'try { removeTemporaryFile() } catch {}',
      errors: [{messageId: 'emptyCatch'}],
    },
    {
      code: 'try { removeTemporaryFile() } catch { /* TODO */ }',
      errors: [{messageId: 'emptyCatch'}],
    },
    {
      code: 'try { removeTemporaryFile() } catch { /* oxlint-disable */ }',
      errors: [{messageId: 'emptyCatch'}],
    },
  ],
})

console.log('no-empty-catch-without-reason: alle RuleTester-Fälle grün')
