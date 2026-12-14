import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { canonicalize, sha256Hex } from './canonical.mjs'
import { coverage, validateRecords } from './validate.mjs'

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

function getField(record, path) {
  return path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), record)
}

export function diffRecords(left, right) {
  const leftMap = new Map(left.map((r) => [r.id, r]))
  const rightMap = new Map(right.map((r) => [r.id, r]))
  const added = right.filter((r) => !leftMap.has(r.id)).map((r) => r.id)
  const removed = left.filter((r) => !rightMap.has(r.id)).map((r) => r.id)
  const fields = [
    'license.spdx',
    'source.integrity',
    'source.commit',
    'source.repo_url',
    'engines',
    'yank.status',
    'review.status',
    'advisories',
    'refs'
  ]
  const changed = []
  for (const [id, l] of leftMap) {
    const r = rightMap.get(id)
    if (!r) continue
    const diffs = []
    for (const field of fields) {
      if (JSON.stringify(getField(l, field)) !== JSON.stringify(getField(r, field))) diffs.push(field)
    }
    if (diffs.length) changed.push({ id, fields: diffs })
  }
  return { added, removed, changed }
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
