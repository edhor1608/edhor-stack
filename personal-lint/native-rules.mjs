import { readFileSync, realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { changedLinesForFile } from './check-type-aware.mjs'

function lineNumber(text, index) {
  return text.slice(0, index).split('\n').length
}

function report(results, text, index, rule, message) {
  results.push({ line: lineNumber(text, index), rule, message })
}

// Macht: verlangt den Promise-Abschluss nach aller potenziell fehlschlagenden Arbeit. Verhindert: bereits erfüllte Expo-Promises trotz späterem Fehler. Wirkt: in Kotlin-Dateien bei promise.resolve innerhalb von try-catch mit späterem promise.reject.
// oxlint-disable-next-line personal/no-one-off-helper -- independent Kotlin Promise settlement rule
function checkPromiseSettlement(text, results) {
  const lines = text.split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].includes('promise.resolve(')) continue

    let balance = 0
    let callFinished = false
    let laterWork = false
    let hasRejectingCatch = false

    for (let cursor = index; cursor < lines.length; cursor += 1) {
      const line = lines[cursor]
      if (!callFinished) {
        for (const character of line.slice(cursor === index ? line.indexOf('promise.resolve(') : 0)) {
          if (character === '(') balance += 1
          if (character === ')') balance -= 1
        }
        callFinished = balance <= 0
        continue
      }

      if (/}\s*catch\b/.test(line)) {
        hasRejectingCatch = lines
          .slice(cursor, Math.min(cursor + 8, lines.length))
          .some((candidate) => candidate.includes('promise.reject('))
        break
      }
      if (/^\s*(?:}|\/\/|$)/.test(line) || /return@\w+/.test(line)) continue
      laterWork = true
    }

    if (laterWork && hasRejectingCatch) {
      results.push({
        line: index + 1,
        rule: 'native/no-promise-settlement-before-fallible-work',
        message:
          'Resolve the Expo Promise only after all fallible work in the try block has completed.',
      })
    }
  }
}

// Macht: erkennt Dispatcher-Limits neben synchronem OkHttp execute(). Verhindert: eine wirkungslose Begrenzung vermeintlich gedrosselter Requests. Wirkt: in Kotlin-Dateien mit maxRequests oder maxRequestsPerHost und synchronem execute().
// oxlint-disable-next-line personal/no-one-off-helper -- independent OkHttp synchronous execute rule
function checkOkHttpDispatcher(text, results) {
  if (!/maxRequests(?:PerHost)?\s*=/.test(text)) return
  for (const match of text.matchAll(/\.execute\s*\(\s*\)/g)) {
    report(
      results,
      text,
      match.index,
      'native/no-dispatcher-limit-for-sync-okhttp',
      'OkHttp Dispatcher limits do not throttle synchronous execute(); add an explicit coroutine concurrency limit.',
    )
  }
}

// Macht: verlangt das Steppen lesender SQLite-PRAGMA-Cursor oder execSQL für schreibende PRAGMAs. Verhindert: wirkungslose lazy rawQuery-Aufrufe. Wirkt: in Kotlin-Dateien bei rawQuery("PRAGMA ...").use-Blöcken.
// oxlint-disable-next-line personal/no-one-off-helper -- independent SQLite PRAGMA cursor rule
function checkPragmas(text, results) {
  const pattern = /rawQuery\s*\(\s*"PRAGMA[^\n]*\)[\s\S]{0,120}?\.use\s*\{([\s\S]{0,300}?)\}/g
  for (const match of text.matchAll(pattern)) {
    const lineStart = text.lastIndexOf('\n', match.index) + 1
    if (text.slice(lineStart, match.index).includes('//')) continue
    if (/moveTo(?:First|Next)\s*\(/.test(match[1])) continue
    report(
      results,
      text,
      match.index,
      'native/no-unstepped-sqlite-pragma',
      'rawQuery is lazy: step the PRAGMA cursor for readback, or use execSQL for a setting.',
    )
  }
}

// Macht: verlangt einen eindeutigen sekundären Sortierschlüssel für paginierte updated_at-Abfragen. Verhindert: driftende oder doppelte Datensätze bei gleichen Zeitstempeln. Wirkt: in Kotlin-, Swift- und SQL-Dateien bei ORDER BY updated_at DESC mit LIMIT und OFFSET.
// oxlint-disable-next-line personal/no-one-off-helper -- independent SQLite pagination tie-breaker rule
function checkStablePagination(text, results) {
  const pattern = /ORDER\s+BY\s+updated_at\s+DESC([\s\S]{0,120}?)LIMIT\s+\?\s+OFFSET\s+\?/gi
  for (const match of text.matchAll(pattern)) {
    if (/\b(?:id|_id)\b/i.test(match[1])) continue
    report(
      results,
      text,
      match.index,
      'native/require-stable-sqlite-pagination-order',
      'Paginated updated_at ordering needs a unique secondary key so equal timestamps cannot drift across pages.',
    )
  }
}

export function checkText(text, filename = '') {
  const results = []
  if (/\.kts?$/.test(filename)) {
    checkPromiseSettlement(text, results)
    checkOkHttpDispatcher(text, results)
    checkPragmas(text, results)
  }
  if (/\.(?:kt|kts|swift|sql)$/.test(filename)) {
    checkStablePagination(text, results)
  }
  return results
}

function main() {
  for (const filename of process.argv.slice(2)) {
    const text = readFileSync(filename, 'utf8')
    const changedLines = changedLinesForFile(filename)
    for (const result of checkText(text, filename)) {
      if (changedLines !== null && !changedLines.has(result.line)) continue
      console.log(`${filename}:${result.line}:1 ${result.message} (${result.rule})`)
    }
  }
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  main()
}
