import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recordHash } from '../src/canonical.mjs'
import { validateRecord, validateRecords } from '../src/validate.mjs'
import { readRecordsFile } from '../src/feed.mjs'

const feed = readRecordsFile(new URL('../feeds/v0.1/evidence.jsonl', import.meta.url))
const HCB_URL =
  'https://github.com/PerryLink/dsh-hcb/blob/13615322be4f779406208adf6f6e917a780d6e3d/data/matrix.json'
const HCB_SHA256 = '75ed12d679f3ff57fb315ffe7cb062935212b1f75f69d6ba4a33f0f1955ac005'
const FEED_URL =
  'https://github.com/PerryLink/dsh-advisory-feed/blob/a586914be9837e99b77ddac4ec5c2d9afd07db5b/advisories.json'
const FEED_SHA256 = 'd8f5f8d1d017589d5b9c1db2f07633264af3dcc5142d31a04b491f0bc82a2f25'

const refsFor = (record, project) =>
  (Array.isArray(record.refs) ? record.refs : []).filter((ref) => ref.project === project)

test('every record references the advisory feed snapshot with URL, hash and check time', () => {
  const ids = new Set()
  for (const record of feed) {
    assert.ok(Array.isArray(record.refs), `${record.id}: refs missing`)
    const refs = refsFor(record, 'dsh-advisory-feed')
    assert.equal(refs.length, 1, `${record.id}: expected one advisory feed ref`)
    const [ref] = refs
    assert.equal(ref.type, 'advisory-feed')
    assert.equal(ref.id, 'advisories.json@2026-12-17')
    assert.equal(ref.url, FEED_URL)
    assert.equal(ref.sha256, FEED_SHA256)
    assert.match(ref.sha256, /^[0-9a-f]{64}$/)
    assert.equal(Number.isNaN(Date.parse(ref.checked_at)), false)
    ids.add(ref.id)
  }
  assert.deepEqual([...ids], ['advisories.json@2026-12-17'])
})

test('HCB refs bind the exact subject version to the pinned HCB matrix row', () => {
  const withHcb = feed.filter((record) => refsFor(record, 'dsh-hcb').length > 0)
  assert.equal(withHcb.length, 143)
  assert.equal(feed.length - withHcb.length, 20)
  for (const record of withHcb) {
    const refs = refsFor(record, 'dsh-hcb')
    assert.equal(refs.length, 1)
    const [ref] = refs
    assert.equal(ref.type, 'hcb-row')
    assert.equal(ref.id, `${record.subject.name}@${record.subject.version}`)
    assert.equal(ref.url, HCB_URL)
    assert.equal(ref.sha256, HCB_SHA256)
    assert.equal(Number.isNaN(Date.parse(ref.checked_at)), false)
  }
  // The 20 original PerryLink sample pins are not HCB rows, so they only
  // carry the advisory-feed reference.
  for (const record of feed.filter((entry) => refsFor(entry, 'dsh-hcb').length === 0)) {
    assert.equal(record.refs.length, 1)
  }
})

test('refs are covered by the record hash and the legacy no-refs shape still validates', () => {
  const record = feed.find((entry) => refsFor(entry, 'dsh-hcb').length > 0)
  const tampered = structuredClone(record)
  tampered.refs[0].sha256 = '0'.repeat(64)
  assert.ok(validateRecord(tampered).some((error) => error.includes('record_hash')))
  tampered.record_hash = recordHash(tampered)
  assert.deepEqual(validateRecord(tampered), [])

  const withoutRefs = structuredClone(record)
  delete withoutRefs.refs
  withoutRefs.record_hash = recordHash(withoutRefs)
  assert.deepEqual(validateRecord(withoutRefs), [])
  assert.deepEqual(validateRecords([withoutRefs]), [])
})

test('malformed ref fields are rejected once the hash is recomputed', () => {
  const base = feed.find((entry) => refsFor(entry, 'dsh-advisory-feed').length > 0)
  const badUrl = structuredClone(base)
  badUrl.refs[0].url = 'not-a-url'
  badUrl.record_hash = recordHash(badUrl)
  assert.ok(validateRecord(badUrl).some((error) => error.includes('refs[0].url')))

  const badSha = structuredClone(base)
  badSha.refs[0].sha256 = 'xyz'
  badSha.record_hash = recordHash(badSha)
  assert.ok(validateRecord(badSha).some((error) => error.includes('refs[0].sha256')))
})
