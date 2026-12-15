#!/usr/bin/env node
import { readRecordsFile, readRecordsDir, diffRecords, summarize, buildFeed, verifyFeedDir } from '../src/feed.mjs'
import { validateRecords, coverage } from '../src/validate.mjs'
import { verifyOnline } from '../src/online.mjs'
import { resolve } from 'node:path'

const VERSION = '0.1.0'

function usage() {
  console.log(`plugin-evidence-exchange ${VERSION}

Usage:
  plugin-evidence-exchange validate <record-or-feed>
  plugin-evidence-exchange verify <record-or-feed> [--online] [--json]
  plugin-evidence-exchange verify-feed <feed-dir> [--json]
  plugin-evidence-exchange diff <a> <b> [--json]
  plugin-evidence-exchange summary <record-or-feed> [--json]
  plugin-evidence-exchange build [--records <dir>] [--out <dir>]
  plugin-evidence-exchange --version

Independent and unofficial. Not affiliated with, sponsored by, or endorsed by DeepSeek.
This tool validates records and recalculates hashes. It does not install or execute plugins.`)
}

function option(args, name, fallback) {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}

function load(path) {
  try {
    return readRecordsFile(path)
  } catch (error) {
    console.error(`Cannot read ${path}: ${error.message}`)
    process.exit(2)
  }
}

const args = process.argv.slice(2)
const command = args[0]

if (!command || command === '--help' || command === '-h') {
  usage()
  process.exit(0)
}
if (command === '--version' || command === 'version') {
  console.log(VERSION)
  process.exit(0)
}

if (command === 'build') {
  const recordsDir = resolve(option(args, '--records', 'records'))
  const outDir = resolve(option(args, '--out', 'feeds/v0.1'))
  let records
  try {
    records = readRecordsDir(recordsDir)
  } catch (error) {
    console.error(`Cannot read records: ${error.message}`)
    process.exit(2)
  }
  const errors = validateRecords(records)
  if (errors.length) {
    console.error(`Invalid records (${errors.length}):`)
    for (const error of errors) console.error(`- ${error}`)
    process.exit(1)
  }
  const result = buildFeed(records, outDir, new Date().toISOString())
  if (!result.ok) {
    console.error(result.errors.join('\n'))
    process.exit(1)
  }
  console.log(JSON.stringify(result, null, 2))
  process.exit(0)
}

const first = args[1]
if (!first) {
  usage()
  process.exit(2)
}

if (command === 'diff') {
  const second = args[2]
  if (!second) {
    usage()
    process.exit(2)
  }
  const left = load(first)
  const right = load(second)
  const sideErrors = [
    ...validateRecords(left).map((error) => `a: ${error}`),
    ...validateRecords(right).map((error) => `b: ${error}`)
  ]
  if (sideErrors.length) {
    console.error(`Invalid records (${sideErrors.length}):`)
    for (const error of sideErrors) console.error(`- ${error}`)
    process.exit(1)
  }
  const diff = diffRecords(left, right)
  if (args.includes('--json')) console.log(JSON.stringify(diff, null, 2))
  else {
    console.log(`added: ${diff.added.length}; removed: ${diff.removed.length}; changed: ${diff.changed.length}`)
    for (const id of diff.added) console.log(`+ ${id}`)
    for (const id of diff.removed) console.log(`- ${id}`)
    for (const item of diff.changed) console.log(`~ ${item.id}: ${item.fields.join(', ')}`)
  }
  const hasDiff = diff.added.length + diff.removed.length + diff.changed.length > 0
  process.exit(hasDiff ? 1 : 0)
}

if (command === 'verify-feed') {
  let result
  try {
    result = verifyFeedDir(resolve(first))
  } catch (error) {
    console.error(`Cannot verify feed: ${error.message}`)
    process.exit(2)
  }
  if (args.includes('--json')) {
    console.log(JSON.stringify(result, null, 2))
  } else if (result.ok) {
    console.log(`Feed OK: ${result.count} record(s); records_sha256=${result.records_sha256}`)
  } else {
    console.error(`Feed verification failed (${result.errors.length}):`)
    for (const error of result.errors) console.error(`- ${error}`)
  }
  process.exit(result.ok ? 0 : 1)
}

const records = load(first)
const errors = validateRecords(records)

if (command === 'validate') {
  if (errors.length) {
    console.error(`Invalid records (${errors.length}):`)
    for (const error of errors) console.error(`- ${error}`)
    process.exit(1)
  }
  console.log(`Valid ${records.length} record(s)`)
  process.exit(0)
}

if (command === 'verify') {
  if (errors.length) {
    console.error(`Invalid records (${errors.length}):`)
    for (const error of errors) console.error(`- ${error}`)
    process.exit(1)
  }
  const online = args.includes('--online')
  let failed = 0
  const results = []
  for (const record of records) {
    const result = { id: record.id, record_hash: 'ok', coverage: coverage(record).count }
    if (online) {
      const check = await verifyOnline(record)
      result.integrity = check.ok ? 'ok' : 'FAIL'
      result.integrity_detail = check.ok ? undefined : check
      if (!check.ok) failed += 1
    }
    results.push(result)
  }
  if (args.includes('--json')) console.log(JSON.stringify({ verified: results.length, failed, results }, null, 2))
  else {
    console.log(`Verified ${results.length} record(s); failed: ${failed}`)
    for (const result of results) {
      console.log(`${result.id} hash=${result.record_hash} coverage=${result.coverage}${result.integrity ? ` integrity=${result.integrity}` : ''}`)
    }
  }
  process.exit(failed ? 1 : 0)
}

if (command === 'summary') {
  if (errors.length) {
    console.error(`Invalid records (${errors.length}):`)
    for (const error of errors) console.error(`- ${error}`)
    process.exit(1)
  }
  const summary = summarize(records)
  if (args.includes('--json')) console.log(JSON.stringify(summary, null, 2))
  else console.log(JSON.stringify(summary, null, 2))
  process.exit(0)
}

usage()
process.exit(2)
