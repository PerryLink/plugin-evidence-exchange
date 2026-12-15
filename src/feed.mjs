import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalize, sha256Hex } from './canonical.mjs'
import { coverage, validateRecords } from './validate.mjs'

const SHA256_PREFIX_RE = /^sha256:[0-9a-f]{64}$/

export function parseRecordsText(text) {
  const trimmed = text.trim()
  if (!trimmed) return []
  try {
    const value = JSON.parse(trimmed)
    return Array.isArray(value) ? value : [value]
  } catch {
    // Not a single JSON document: fall through to JSONL.
  }
  const lines = trimmed.split(/\r?\n/).filter((line) => line.trim())
  return lines.map((line) => JSON.parse(line))
}

export function readRecordsFile(path) {
  return parseRecordsText(readFileSync(path, 'utf8'))
}

export function readRecordsDir(dir) {
  const out = []
  const walk = (current) => {
    for (const entry of readdirSync(current)) {
      const full = join(current, entry)
      if (statSync(full).isDirectory()) walk(full)
      else if (entry.endsWith('.json')) out.push(...readRecordsFile(full))
    }
  }
  walk(dir)
  return out
}

export function diffRecords(left, right) {
  const leftMap = new Map(left.map((r) => [r.id, r]))
  const rightMap = new Map(right.map((r) => [r.id, r]))
  const added = right.filter((r) => !leftMap.has(r.id)).map((r) => r.id)
  const removed = left.filter((r) => !rightMap.has(r.id)).map((r) => r.id)
  const changed = []
  for (const [id, l] of leftMap) {
    const r = rightMap.get(id)
    if (!r) continue
    const diffs = []
    const keys = new Set([...Object.keys(l), ...Object.keys(r)])
    keys.delete('record_hash')
    for (const key of [...keys].sort()) {
      diffValues(l[key], r[key], key, diffs)
    }
    if (diffs.length) changed.push({ id, fields: diffs })
  }
  return { added, removed, changed }
}

function diffValues(left, right, path, out) {
  if (canonicalize(left) === canonicalize(right)) return
  if (
    left !== null &&
    right !== null &&
    typeof left === 'object' &&
    typeof right === 'object' &&
    !Array.isArray(left) &&
    !Array.isArray(right)
  ) {
    const keys = new Set([...Object.keys(left), ...Object.keys(right)])
    for (const key of [...keys].sort()) {
      diffValues(left[key], right[key], `${path}.${key}`, out)
    }
    return
  }
  out.push(path)
}

export function summarize(records) {
  const licenses = {}
  const yank = {}
  const review = {}
  const coverageTotals = {}
  let enginesDsh = 0
  for (const r of records) {
    const spdx = r.license?.spdx || 'NOASSERTION'
    licenses[spdx] = (licenses[spdx] || 0) + 1
    yank[r.yank?.status || 'unknown'] = (yank[r.yank?.status || 'unknown'] || 0) + 1
    review[r.review?.status || 'unreviewed'] = (review[r.review?.status || 'unreviewed'] || 0) + 1
    if (r.engines?.dsh) enginesDsh += 1
    const c = coverage(r)
    for (const [key, value] of Object.entries(c.checks)) {
      coverageTotals[key] = (coverageTotals[key] || 0) + (value ? 1 : 0)
    }
  }
  return {
    count: records.length,
    licenses,
    yank,
    review,
    engines_dsh: enginesDsh,
    coverage: coverageTotals
  }
}

function csvCell(value) {
  const text = value === undefined || value === null ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function buildFeed(records, outDir, generatedAt = new Date().toISOString()) {
  const errors = validateRecords(records)
  if (errors.length) return { ok: false, errors }

  const sorted = [...records].sort((a, b) => a.id.localeCompare(b.id))
  const jsonl = sorted.map((record) => canonicalize(record)).join('\n') + '\n'
  const recordsSha = sha256Hex(jsonl)
  const index = {
    schema_version: '0.1',
    feed_version: '0.1',
    generated_at: generatedAt,
    count: sorted.length,
    records_sha256: `sha256:${recordsSha}`,
    coverage_version: 1,
    sort_keys: ['id']
  }
  const header = [
    'id',
    'name',
    'version',
    'license',
    'engines.dsh',
    'integrity',
    'commit',
    'yank.status',
    'review.status',
    'advisory_count',
    'collected_at',
    'record_hash'
  ]
  const rows = sorted.map((r) =>
    [
      r.id,
      r.subject.name,
      r.subject.version,
      r.license.spdx,
      r.engines?.dsh || '',
      r.source.integrity,
      r.source.commit || '',
      r.yank.status,
      r.review.status,
      Array.isArray(r.advisories) ? r.advisories.length : '',
      r.collected_at,
      r.record_hash
    ]
      .map(csvCell)
      .join(',')
  )
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'evidence.jsonl'), jsonl)
  writeFileSync(join(outDir, 'index.json'), JSON.stringify(index, null, 2) + '\n')
  writeFileSync(join(outDir, 'evidence.csv'), [header.join(','), ...rows].join('\n') + '\n')
  return {
    ok: true,
    count: sorted.length,
    records_sha256: index.records_sha256,
    files: ['evidence.jsonl', 'index.json', 'evidence.csv']
  }
}

export function verifyFeedDir(dir) {
  const index = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'))
  const records = readRecordsFile(join(dir, 'evidence.jsonl'))
  const errors = []
  if (!index || index.schema_version !== '0.1') errors.push('index.schema_version must be "0.1"')
  if (!index || !Number.isInteger(index.count) || index.count < 0) {
    errors.push('index.count must be a non-negative integer')
  } else if (index.count !== records.length) {
    errors.push(`index.count is ${index.count} but evidence.jsonl has ${records.length} record(s)`)
  }
  if (!index || typeof index.records_sha256 !== 'string' || !SHA256_PREFIX_RE.test(index.records_sha256)) {
    errors.push('index.records_sha256 must be sha256:<64 lowercase hex>')
  }
  errors.push(...validateRecords(records))

  const sorted = [...records].sort((a, b) => String(a?.id ?? '').localeCompare(String(b?.id ?? '')))
  const jsonl = sorted.map((record) => canonicalize(record)).join('\n') + '\n'
  const actual = `sha256:${sha256Hex(jsonl)}`
  if (index && typeof index.records_sha256 === 'string' && index.records_sha256 !== actual) {
    errors.push(`index.records_sha256 ${index.records_sha256} does not match evidence.jsonl (${actual})`)
  }
  return {
    ok: errors.length === 0,
    dir,
    count: records.length,
    records_sha256: actual,
    expected_records_sha256: index?.records_sha256 ?? null,
    errors
  }
}
