import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { recordHash } from '../src/canonical.mjs'
import { validateRecords, coverage, isValidSri, npmTarballUrlIssue } from '../src/validate.mjs'
import { readRecordsFile, diffRecords, summarize, buildFeed, verifyFeedDir } from '../src/feed.mjs'
import { verifyOnline } from '../src/online.mjs'
import { sha256Hex } from '../src/canonical.mjs'

const feed = readRecordsFile(new URL('../feeds/v0.1/evidence.jsonl', import.meta.url))

test('feed has 275 valid records', () => {
  assert.equal(feed.length, 275)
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
  copy[0].license.spdx = copy[0].license.spdx === 'MIT' ? 'Apache-2.0' : 'MIT'
  const diff = diffRecords(feed, copy)
  assert.equal(diff.changed.length, 1)
  assert.ok(diff.changed[0].fields.includes('license.spdx'))
})

test('diff reports every changed field, not just a fixed whitelist', () => {
  const copy = structuredClone(feed)
  copy[0].maintainers[0].name = 'changed-maintainer'
  copy[0].license.source = 'manual'
  copy[0].links.push({ type: 'homepage', url: 'https://example.com/' })
  copy[0].source.published_at = '2026-12-15T00:00:00Z'
  copy[0].yank.reason = 'changed reason'
  copy[0].review.by = 'reviewer'
  copy[0].sboms = [{ url: 'https://example.com/sbom.json' }]
  copy[0].custom_field = { nested: true }
  copy[0].record_hash = recordHash(copy[0])
  const diff = diffRecords(feed, copy)
  assert.equal(diff.changed.length, 1)
  const fields = diff.changed[0].fields
  for (const field of [
    'maintainers',
    'license.source',
    'links',
    'source.published_at',
    'yank.reason',
    'review.by',
    'sboms',
    'custom_field'
  ]) {
    assert.ok(fields.includes(field), `missing diff field ${field}: ${fields.join(', ')}`)
  }
})

test('validate executes the bundled schema for links, commit_source and arrays', () => {
  const withChange = (mutate) => {
    const copy = structuredClone(feed)
    mutate(copy[0])
    copy[0].record_hash = recordHash(copy[0])
    return validateRecords(copy)
  }
  const linksErrors = withChange((record) => {
    record.links = 'not-an-array'
  })
  assert.ok(linksErrors.some((error) => error.includes('links')), 'string links were not rejected')
  const sourceErrors = withChange((record) => {
    record.source.commit_source = 'whatever'
  })
  assert.ok(sourceErrors.some((error) => error.includes('commit_source')), 'bad commit_source was not rejected')
  const sbomErrors = withChange((record) => {
    record.sboms = [{ url: 'https://example.com/sbom.json' }, 'not-an-object']
  })
  assert.ok(sbomErrors.some((error) => error.includes('sboms')), 'non-object sboms entry was not rejected')
  const advisoryErrors = withChange((record) => {
    record.advisory_feed = { url: 'https://example.com/feed.json', sha256: 'xyz' }
  })
  assert.ok(advisoryErrors.some((error) => error.includes('advisory_feed.sha256')), 'malformed advisory feed hash was not rejected')
})

test('validate rejects malformed SRI integrity', () => {
  const copy = structuredClone(feed)
  copy[0].source.integrity = 'x'
  copy[0].record_hash = recordHash(copy[0])
  assert.ok(validateRecords(copy).some((error) => error.includes('well-formed SRI')))
  assert.equal(isValidSri('sha512-XI5MPzVNApjAyhQzphX8BkmKsKUxD4LdyK24iZeQGinBN9yTQT3bFlCBy/aVx2HrNcqQGsdot8ghrjyrvMCoEA=='), true)
  assert.equal(isValidSri('x'), false)
})

test('tarball URLs are restricted to the npm registry and the exact subject', () => {
  const record = feed[0]
  assert.equal(
    npmTarballUrlIssue(record.source.tarball_url, record.subject.name, record.subject.version),
    null
  )
  assert.match(
    npmTarballUrlIssue('https://example.com/tarball.tgz', record.subject.name, record.subject.version),
    /registry\.npmjs\.org/
  )
  assert.match(
    npmTarballUrlIssue(
      'https://registry.npmjs.org/other-package/-/other-package-1.0.0.tgz',
      record.subject.name,
      record.subject.version
    ),
    /path must be/
  )
})

test('verify --online refuses non-registry URLs before fetching', async () => {
  const record = structuredClone(feed[0])
  record.source.tarball_url = 'https://example.com/tarball.tgz'
  const result = await verifyOnline(record)
  assert.equal(result.ok, false)
  assert.match(result.reason, /registry\.npmjs\.org/)

  const noSha512 = structuredClone(feed[0])
  noSha512.source.integrity = 'sha256-' + Buffer.alloc(32, 1).toString('base64')
  const second = await verifyOnline(noSha512)
  assert.equal(second.ok, false)
  assert.match(second.reason, /sha512/)
})

test('summary counts licenses', () => {
  const s = summarize(feed)
  assert.equal(s.count, 275)
  assert.equal(Object.values(s.licenses).reduce((sum, count) => sum + count, 0), 275)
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

test('verify-feed checks index count and records_sha256 through the CLI', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pex-feed-'))
  const built = buildFeed(feed, dir, '2026-12-14T00:00:00Z')
  assert.equal(built.ok, true)
  const cli = fileURLToPath(new URL('../bin/cli.mjs', import.meta.url))
  const okRun = spawnSync(process.execPath, [cli, 'verify-feed', dir], { encoding: 'utf8' })
  assert.equal(okRun.status, 0, okRun.stderr)
  assert.match(okRun.stdout, /Feed OK: 275 record\(s\)/)

  const jsonlPath = join(dir, 'evidence.jsonl')
  const lines = readFileSync(jsonlPath, 'utf8').trim().split('\n')
  writeFileSync(jsonlPath, lines.slice(0, 274).join('\n') + '\n')
  const badRun = spawnSync(process.execPath, [cli, 'verify-feed', dir], { encoding: 'utf8' })
  assert.equal(badRun.status, 1)
  assert.match(badRun.stderr, /index\.count is 275 but evidence\.jsonl has 274/)
  assert.match(badRun.stderr, /records_sha256/)
})
