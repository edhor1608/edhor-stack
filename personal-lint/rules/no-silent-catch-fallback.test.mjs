import {RuleTester} from 'eslint'
import rule from './no-silent-catch-fallback.mjs'

const tester = new RuleTester({
  languageOptions: {ecmaVersion: 'latest', sourceType: 'module'},
})

tester.run('no-silent-catch-fallback', rule, {
  valid: [
    'function load() { try { return work() } catch (error) { report(error); return null } }',
    'function load() { try { return work() } catch (error) { throw error } }',
    'function load() { try { return work() } catch { return {error: true} } }',
    'function isJson(value) { try { JSON.parse(value); return true } catch { return false } }',
    'promise.catch(error => { report(error); return null })',
    'async function update() { try { await core.update() } catch (error) { logger.error(error); throw error } return ok() }',
    'async function update() { try { await core.update() } catch (error) { logger.error(error) } }',
    'async function update() { try { await core.update() } catch (error) { logger.error(error); return fail(error) } return ok() }',
    'async function update() { try { return await core.update() } catch (error) { logger.error(error) } return Boom.badGateway() }',
    'async function update() { try { await core.update() } catch (error) { cache.delete(key) } return ok() }',
    'async function pipe() { try { await core.update() } catch (error) { stream.error(error) } return ok() }',
    'function load() { try { work() } catch {} next() }',
    'async function update() { try { await core.update() } catch (error) { logger.child(error) } return ok() }',
    'async function run(kind) { switch (kind) { case 1: try { await core.update() } catch (error) { logger.error(error) } next() } }',
  ],
  invalid: [
    {
      code: 'function load() { try { return work() } catch { return null } }',
      errors: [{messageId: 'silentFallback'}],
    },
    {
      code: 'function load() { try { return work() } catch { return undefined } }',
      errors: [{messageId: 'silentFallback'}],
    },
    {
      code: 'function load() { try { return work() } catch { return } }',
      errors: [{messageId: 'silentFallback'}],
    },
    {
      code: 'promise.catch(() => [])',
      errors: [{messageId: 'silentFallback'}],
    },
    {
      code: 'function load() { try { return work() } catch {} return {} }',
      errors: [{messageId: 'silentFallback'}],
    },
    {
      code: 'async function update() { try { await core.update() } catch (error) { this.logger.error({err: error}, "core failed") } return h.response(saved) }',
      errors: [{messageId: 'logAndContinue'}],
    },
    {
      code: 'async function remove() { await Workflow.deleteOne(filter); try { await core.deleteSchedule(id) } catch (error) { console.error(error) } return {deleted: true} }',
      errors: [{messageId: 'logAndContinue'}],
    },
    {
      code: 'async function update() { try { await core.update() } catch (error) { logger.error(error); Sentry.captureException(error) } return ok() }',
      errors: [{messageId: 'logAndContinue'}],
    },
    {
      code: 'async function update(request) { try { await core.update() } catch (error) { request.log(["error"], error) } return ok() }',
      errors: [{messageId: 'logAndContinue'}],
    },
  ],
})

console.log('no-silent-catch-fallback: alle RuleTester-Fälle grün')
