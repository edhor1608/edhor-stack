import assert from 'node:assert/strict'
import { checkText } from '../native-rules.mjs'

function rules(code, filename = 'Example.kt') {
  return checkText(code, filename).map((result) => result.rule)
}

assert.deepEqual(
  rules(`try {
    promise.resolve(null as Any?)
    setSyncConfig(config)
  } catch (error: Exception) {
    promise.reject("CONFIG", error.message, error)
  }`),
  ['native/no-promise-settlement-before-fallible-work'],
)
assert.deepEqual(
  rules(`try {
    setSyncConfig(config)
    promise.resolve(null as Any?)
  } catch (error: Exception) {
    promise.reject("CONFIG", error.message, error)
  }`),
  [],
)
assert.deepEqual(
  rules(`val client = OkHttpClient.Builder().dispatcher(Dispatcher().apply {
    maxRequests = 3
  }).build()
  client.newCall(request).execute()`),
  ['native/no-dispatcher-limit-for-sync-okhttp'],
)
assert.deepEqual(
  rules('db.rawQuery("PRAGMA journal_mode = WAL", null).use { }'),
  ['native/no-unstepped-sqlite-pragma'],
)
assert.deepEqual(
  rules('db.rawQuery("PRAGMA journal_mode", null).use { cursor -> cursor.moveToFirst() }'),
  [],
)
assert.deepEqual(
  rules('// db.rawQuery("PRAGMA journal_mode = WAL", null).use { }'),
  [],
)
assert.deepEqual(
  rules('SELECT * FROM items ORDER BY updated_at DESC LIMIT ? OFFSET ?', 'query.sql'),
  ['native/require-stable-sqlite-pagination-order'],
)
assert.deepEqual(
  rules('SELECT * FROM items ORDER BY updated_at DESC, id DESC LIMIT ? OFFSET ?', 'query.sql'),
  [],
)

console.log('native-rules: all cases passed')
