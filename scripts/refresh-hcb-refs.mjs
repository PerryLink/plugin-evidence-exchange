#!/usr/bin/env node
// Refresh the HCB refs (and sources.json) without re-collecting npm metadata.
//
// It rewrites only the `dsh-hcb` refs of existing records to the current HCB
// snapshot, keeps the advisory-feed and any other refs, recomputes record
// hashes and rebuilds the feed. It cannot add a record for a new package
// version (npm metadata is required for that); run the collector instead when
// the target list grows.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recordHash } from '../src/canonical.mjs'
import { buildFeed, readRecordsDir } from '../src/feed.mjs'
import {
  buildHcbRefs,
  hcbRawUrl,
  hcbSourceDocument,
  hcbTargets,
  loadHcbSnapshot,
  resolveHcbRef
} from '../src/hcb.mjs'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

function sortRefs(refs) {
  return refs.sort((a, b) =>
    `${a.project}:${a.type}:${a.id}`.localeCompare(`${b.project}:${b.type}:${b.id}`)
  )
}

async function fetchText(url, label) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${label}: HTTP ${response.status}`)
  return response.text()
}

export async function refreshHcbRefs({
  hcbDir = null,
  hcbRef = null,
  recordsDir = join(ROOT, 'records'),
  feedDir = join(ROOT, 'feeds', 'v0.1'),
  sourcesPath = join(ROOT, 'sources.json'),
  collectedAt = null,
  dryRun = false,
  fetchFile = fetchText
} = {}) {
  const existingSources = existsSync(sourcesPath) ? JSON.parse(readFileSync(sourcesPath, 'utf8')) : null
  const timestamp = collectedAt || process.env.COLLECTED_AT || existingSources?.generated_at || new Date().toISOString()
  const ref = hcbRef || resolveHcbRef({ hcbDir })

  const readFile = async (relativePath) => {
    if (hcbDir) return readFileSync(join(hcbDir, relativePath), 'utf8')
    return fetchFile(hcbRawUrl(ref, relativePath), `dsh-hcb ${relativePath}`)
  }
  const snapshot = await loadHcbSnapshot({ ref, readFile })
  const records = readRecordsDir(recordsDir)
  const targetIds = new Set(hcbTargets(snapshot).map((target) => `${target.name}@${target.version}`))
  const recordIds = new Set(records.map((record) => `${record.subject.name}@${record.subject.version}`))
  const missingTargets = [...targetIds].filter((id) => !recordIds.has(id)).sort()
  const changed = []
  let hcbRefsAdded = 0
  for (const record of records) {
    const name = record.subject.name
    const version = record.subject.version
    const otherRefs = (Array.isArray(record.refs) ? record.refs : []).filter((item) => item.project !== 'dsh-hcb')
    const nextHcbRefs = buildHcbRefs({ name, version, snapshot, checkedAt: timestamp })
    hcbRefsAdded += nextHcbRefs.length
    const nextRefs = sortRefs([...otherRefs, ...nextHcbRefs])
    if (JSON.stringify(nextRefs) === JSON.stringify(record.refs || [])) continue
    const next = { ...record, refs: nextRefs }
    next.record_hash = recordHash(next)
    changed.push({ path: join(recordsDir, name, `${version}.json`), record: next })
  }
  for (const item of changed) {
    if (!dryRun) writeFileSync(item.path, JSON.stringify(item.record, null, 2) + '\n')
  }
  const changedById = new Map(changed.map((item) => [item.record.id, item.record]))
  const nextRecords = records.map((record) => changedById.get(record.id) || record)
  let feedResult = null
  if (!dryRun) {
    feedResult = buildFeed(nextRecords, feedDir, timestamp)
    if (!feedResult.ok) throw new Error(feedResult.errors.join('\n'))
  }
  const sources = {
    ...(existingSources || { schema_version: '0.1' }),
    generated_at: timestamp,
    hcb: hcbSourceDocument(snapshot, timestamp),
    ...(existingSources?.advisory_feed ? { advisory_feed: existingSources.advisory_feed } : {})
  }
  if (!dryRun) writeFileSync(sourcesPath, JSON.stringify(sources, null, 2) + '\n')
  return {
    ref,
    records: records.length,
    changed: changed.length,
    hcbRefs: hcbRefsAdded,
    runtimeTargets: snapshot.runtimeBySpec.size,
    missingTargets,
    dryRun,
    feed: feedResult
  }
}

function usage() {
  return `Refresh HCB refs in existing PEX records (no npm metadata fetch).

Usage:
  node scripts/refresh-hcb-refs.mjs [options]

Options:
  --hcb-dir <dir>       local HCB checkout (default: PEX_HCB_DIR or ../dsh-hcb)
  --hcb-ref <ref>       HCB commit used in URLs (default: PEX_HCB_REF, local HEAD, or the pinned ref)
  --records <dir>       records directory (default: records)
  --out <dir>           feed directory (default: feeds/v0.1)
  --sources <file>      sources.json path (default: sources.json)
  --collected-at <iso>  checked_at / generated_at timestamp (default: COLLECTED_AT or the existing sources.json)
  --dry-run             report what would change without writing
  --help

This refreshes refs for existing records only. Run
collectors/collect-perrylink.mjs to add new name@version targets.`
}

function parseArgs(argv) {
  const options = {
    hcbDir: process.env.PEX_HCB_DIR || (existsSync(join(ROOT, '..', 'dsh-hcb')) ? join(ROOT, '..', 'dsh-hcb') : null),
    hcbRef: process.env.PEX_HCB_REF || null,
    recordsDir: join(ROOT, 'records'),
    feedDir: join(ROOT, 'feeds', 'v0.1'),
    sourcesPath: join(ROOT, 'sources.json'),
    collectedAt: null,
    dryRun: false,
    help: false
  }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const value = () => {
      if (index + 1 >= argv.length) throw new Error(`missing value for ${arg}`)
      return argv[++index]
    }
    if (arg === '--help' || arg === '-h') options.help = true
    else if (arg === '--dry-run') options.dryRun = true
    else if (arg === '--hcb-dir') options.hcbDir = resolve(value())
    else if (arg === '--hcb-ref') options.hcbRef = value()
    else if (arg === '--records') options.recordsDir = resolve(value())
    else if (arg === '--out') options.feedDir = resolve(value())
    else if (arg === '--sources') options.sourcesPath = resolve(value())
    else if (arg === '--collected-at') options.collectedAt = value()
    else throw new Error(`unknown argument: ${arg}`)
  }
  return options
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const options = parseArgs(process.argv.slice(2))
    if (options.help) {
      process.stdout.write(`${usage()}\n`)
      process.exit(0)
    }
    const result = await refreshHcbRefs(options)
    process.stdout.write(
      `${result.dryRun ? 'would refresh' : 'refreshed'} ${result.records} record(s) at HCB ${result.ref}: ` +
      `${result.changed} changed, ${result.hcbRefs} HCB refs, ${result.runtimeTargets} runtime target identities, ` +
      `${result.missingTargets.length} target(s) without a record\n`
    )
    if (result.missingTargets.length) {
      process.stdout.write(`run collectors/collect-perrylink.mjs to add: ${result.missingTargets.join(', ')}\n`)
    }
    process.exit(0)
  } catch (error) {
    process.stderr.write(`refresh-hcb-refs.mjs: ${error.message}\n`)
    process.exit(1)
  }
}
