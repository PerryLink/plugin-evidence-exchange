import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { recordHash } from '../src/canonical.mjs'
import { validateRecord, validateRecords } from '../src/validate.mjs'
import { readRecordsFile } from '../src/feed.mjs'

const feed = readRecordsFile(new URL('../feeds/v0.1/evidence.jsonl', import.meta.url))
const sources = JSON.parse(readFileSync(new URL('../sources.json', import.meta.url), 'utf8'))

const HCB_REF = '09c5946440c409b06e809687fa837497fd25d091'
const HCB_BLOB = `https://github.com/PerryLink/dsh-hcb/blob/${HCB_REF}`
const DECLARED_SHA = '75ed12d679f3ff57fb315ffe7cb062935212b1f75f69d6ba4a33f0f1955ac005'
const RUNTIME_INDEX_SHA = '1e6980ce5ebebe2d3d302130672f08da83df070b654afcdd86aa41bdc60267b1'
const RUNTIME_HOST_SHA = {
  '0.3.0-rc.2': '4d514ba8905c921a8b8426476c7921f039e40457b1de29085bfed9ed71c29711',
  '0.3.0-rc.3': '8dd7a0ea9c3158fe1186f2085c6a52f71d09e43127a34d858b6757679952f8d9'
}
const FEED_URL =
  'https://github.com/PerryLink/dsh-advisory-feed/blob/a586914be9837e99b77ddac4ec5c2d9afd07db5b/advisories.json'
const FEED_SHA256 = 'd8f5f8d1d017589d5b9c1db2f07633264af3dcc5142d31a04b491f0bc82a2f25'

const refsFor = (record, project) =>
  (Array.isArray(record.refs) ? record.refs : []).filter((ref) => ref.project === project)
const refsOfType = (record, type) =>
  (Array.isArray(record.refs) ? record.refs : []).filter((ref) => ref.type === type)

test('sources.json pins the current HCB snapshot and advisory feed', () => {
  assert.equal(sources.schema_version, '0.1')
  assert.equal(sources.hcb.commit, HCB_REF)
  assert.equal(sources.hcb.version, '0.16.0')
  assert.equal(sources.hcb.declared.path, 'data/matrix.json')
  assert.equal(sources.hcb.declared.rows, 143)
  assert.equal(sources.hcb.declared.latestHost, '0.2.2-rc.3')
  assert.equal(sources.hcb.declared.sha256, DECLARED_SHA)
  assert.equal(sources.hcb.runtime.index.path, 'data/runtime/index.json')
  assert.equal(sources.hcb.runtime.index.latestHost, '0.3.0-rc.3')
  assert.equal(sources.hcb.runtime.index.sha256, RUNTIME_INDEX_SHA)
  assert.deepEqual(Object.keys(sources.hcb.runtime.hosts).sort(), ['0.3.0-rc.2', '0.3.0-rc.3'])
  for (const [host, sha] of Object.entries(RUNTIME_HOST_SHA)) {
    assert.equal(sources.hcb.runtime.hosts[host].sha256, sha)
    assert.equal(sources.hcb.runtime.hosts[host].rows, 83)
    assert.equal(sources.hcb.runtime.hosts[host].environment.platform, 'linux')
    assert.equal(sources.hcb.runtime.hosts[host].environment.template, 'web')
  }
  assert.equal(sources.advisory_feed.sha256, FEED_SHA256)
  assert.equal(sources.advisory_feed.snapshot_date, '2026-12-17')
})

test('every record references the advisory feed snapshot with URL, hash and check time', () => {
  assert.equal(feed.length, 275)
  assert.equal(new Set(feed.map((record) => record.subject.name)).size, 218)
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
  }
})

test('declared HCB refs bind exact versions to the pinned 143-row matrix', () => {
  const withHcb = feed.filter((record) => refsOfType(record, 'hcb-row').length > 0)
  assert.equal(withHcb.length, 143)
  for (const record of withHcb) {
    const refs = refsOfType(record, 'hcb-row')
    assert.equal(refs.length, 1)
    const [ref] = refs
    assert.equal(ref.project, 'dsh-hcb')
    assert.equal(ref.id, `${record.subject.name}@${record.subject.version}`)
    assert.equal(ref.url, `${HCB_BLOB}/data/matrix.json`)
    assert.equal(ref.sha256, DECLARED_SHA)
    assert.equal(Number.isNaN(Date.parse(ref.checked_at)), false)
  }
})

test('runtime HCB refs cover both 0.3.0 hosts and keep the separate datasets distinct', () => {
  const withRuntime = feed.filter((record) => refsOfType(record, 'hcb-runtime-row').length > 0)
  assert.equal(withRuntime.length, 116)
  const withIndex = feed.filter((record) => refsOfType(record, 'hcb-runtime-index').length > 0)
  assert.equal(withIndex.length, 116)
  let rowRefs = 0
  for (const record of withRuntime) {
    const indexRefs = refsOfType(record, 'hcb-runtime-index')
    assert.equal(indexRefs.length, 1)
    const [indexRef] = indexRefs
    assert.equal(indexRef.id, 'runtime-index@0.3.0-rc.3')
    assert.equal(indexRef.url, `${HCB_BLOB}/data/runtime/index.json`)
    assert.equal(indexRef.sha256, RUNTIME_INDEX_SHA)

    const rows = refsOfType(record, 'hcb-runtime-row')
    assert.ok(rows.length >= 1 && rows.length <= 2)
    for (const ref of rows) {
      const host = ref.id.split('/')[0]
      assert.ok(['0.3.0-rc.2', '0.3.0-rc.3'].includes(host), ref.id)
      assert.equal(ref.id, `${host}/${record.subject.name}@${record.subject.version}`)
      assert.equal(ref.url, `${HCB_BLOB}/data/runtime/${host}/matrix.json`)
      assert.equal(ref.sha256, RUNTIME_HOST_SHA[host])
    }
    rowRefs += rows.length
    const ids = (record.refs || []).map((ref) => `${ref.project}:${ref.type}:${ref.id}`)
    assert.equal(new Set(ids).size, ids.length, `${record.id}: duplicate ref`)
  }
  assert.equal(rowRefs, 163)
  // No exact name@version is in both HCB datasets.
  for (const record of feed) {
    assert.equal(refsOfType(record, 'hcb-row').length + refsOfType(record, 'hcb-runtime-row').length > 2, false)
  }
})

test('records outside HCB coverage still carry only the advisory-feed ref', () => {
  const hcbCovered = feed.filter((record) => refsFor(record, 'dsh-hcb').length > 0)
  assert.equal(hcbCovered.length, 259)
  const uncovered = feed.filter((record) => refsFor(record, 'dsh-hcb').length === 0)
  assert.equal(uncovered.length, 16)
  for (const record of uncovered) {
    assert.equal(record.refs.length, 1)
    assert.equal(record.refs[0].project, 'dsh-advisory-feed')
  }
})

test('refs are covered by the record hash and the legacy no-refs shape still validates', () => {
  const record = feed.find((entry) => refsOfType(entry, 'hcb-row').length > 0)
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
