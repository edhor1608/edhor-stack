import { RuleTester } from 'eslint'
import rule from './no-logging-whole-objects.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-logging-whole-objects', rule, {
  valid: [
    'logger.info({ host: connection.host }, "connected")',
    'logger.debug({ requestId: request.info.id }, "start")',
    'this.logger.error({ err }, "failed")',
    'cache.set(database)',
    { code: 'console.log("Request", request)', filename: '/repo/test/helpers/base-service.ts' },
  ],
  invalid: [
    { code: 'logger.info({ connection }, "connected")', errors: [{ messageId: 'wholeObject' }] },
    { code: 'this.logger.debug(database, "created workflow")', errors: [{ messageId: 'wholeObject' }] },
    { code: 'console.log(request)', errors: [{ messageId: 'wholeObject' }] },
    { code: 'logger.info({ request })', errors: [{ messageId: 'wholeObject' }] },
    { code: 'logger.info({ ...connection })', errors: [{ messageId: 'wholeObject' }] },
    { code: 'logger.warn({ headers: request.headers }, "auth failed")', errors: [{ messageId: 'wholeObject' }] },
    { code: 'log.info({ conn: mongoose.connection })', errors: [{ messageId: 'wholeObject' }] },
  ],
})

console.log('no-logging-whole-objects: alle RuleTester-Fälle grün')
