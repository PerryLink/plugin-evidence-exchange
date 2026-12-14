import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordHash } from '../src/canonical.mjs'
import { validateRecords, coverage } from '../src/validate.mjs'
import { readRecordsFile, diffRecords, summarize, buildFeed } from '../src/feed.mjs'
import { sha256Hex } from '../src/canonical.mjs'

const feed = readRecordsFile(new URL('../feeds/v0.1/evidence.jsonl', import.meta.url))

test('sample feed has 20 valid records', () => {
  assert.equal(feed.length, 20)
  assert.deepEqual(validateRecords(feed), [])
})

test('every sample record has a matching record hash', () => {
  for (const record of feed) {
    assert.equal(record.record_hash, recordHash(record), record.id)
  }
})

test('coverage is field coverage, not a score', () => {
  const c = coverage(feed[0])
  assert.equal(Object.keys(c.checks).length, 8)
  assert.ok(c.count >= 0 && c.count <= 8)
  assert.match(c.note, /not a safety or quality score/)
})

test('a changed id is rejected', () => {
  const copy = structuredClone(feed)
  copy[0].id = 'pex:wrong@0.0.0'
  assert.ok(validateRecords(copy).some((e) => e.includes('id must equal')))
})

test('diff reports a license change', () => {
  const copy = structuredClone(feed)
  copy[0].license.spdx = 'MIT'
  const diff = diffRecords(feed, copy)
  assert.equal(diff.changed.length, 1)
  assert.ok(diff.changed[0].fields.includes('license.spdx'))
})

test('summary counts licenses', () => {
  const s = summarize(feed)
  assert.equal(s.count, 20)
  assert.equal(s.licenses['Apache-2.0'] + s.licenses.MIT, 20)
})

test('buildFeed is byte-stable for the same records', () => {
  const dirA = mkdtempSync(join(tmpdir(), 'pex-a-'))
  const dirB = mkdtempSync(join(tmpdir(), 'pex-b-'))
  const a = buildFeed(feed, dirA, '2026-12-14T00:00:00Z')
  const b = buildFeed(feed, dirB, '2026-12-14T00:00:00Z')
  assert.equal(a.records_sha256, b.records_sha256)
  const jsonl = readFileSync(join(dirA, 'evidence.jsonl'), 'utf8')
  assert.equal(`sha256:${sha256Hex(jsonl)}`, a.records_sha256)
})
