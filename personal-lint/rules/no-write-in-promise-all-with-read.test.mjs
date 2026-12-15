import { RuleTester } from 'eslint'
import rule from './no-write-in-promise-all-with-read.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('no-write-in-promise-all-with-read', rule, {
  valid: [
    'await Promise.all([AccountService.me(token), Order.findById(id)])',
    'await Promise.all([a.save(), b.save()])',
    'await Promise.all(items.map((item) => item.save()))',
    'const account = await AccountService.me(token); await Session.updateOne(filter, update)',
    'await Promise.all([Voucher.deleteMany(filter), this.revokeCredits(filter)])',
    'await Promise.all([Order.findOneAndUpdate(filter, update), Item.updateMany(filter, update)])',
    { code: 'await Promise.all([order.deleteOne(), Customer.findById(id)])', filename: '/repo/test/unit/order.spec.ts' },
  ],
  invalid: [
    {
      code: 'await Promise.all([Session.updateOne(filter, update).exec(), AccountService.me(token)])',
      errors: [{ messageId: 'writeBesideRead' }],
    },
    {
      code: 'await Promise.all([await Session.updateOne(filter, update), loadAccount(id)])',
      errors: [{ messageId: 'writeBesideRead' }],
    },
    {
      code: 'await Promise.all([Session.updateOne(filter, update), AccountService.me(token)])',
      errors: [{ messageId: 'writeBesideRead' }],
    },
    {
      code: 'await Promise.all([order?.updateOne(update), core.getSchedule(id)])',
      errors: [{ messageId: 'writeBesideRead' }],
    },
  ],
})

console.log('no-write-in-promise-all-with-read: all RuleTester cases passed')
