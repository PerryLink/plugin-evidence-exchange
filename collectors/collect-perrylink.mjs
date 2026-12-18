#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recordHash } from '../src/canonical.mjs'
import { buildFeed } from '../src/feed.mjs'
import {
  buildHcbRefs,
  hcbRawUrl,
  hcbSourceDocument,
  hcbTargets,
  loadHcbSnapshot,
  resolveHcbRef
} from '../src/hcb.mjs'

// The original 20 PerryLink sample records are pinned to their v0.1.0
// versions so the snapshot is reproducible; a later collection can bump them.
const PACKAGES = [
  { name: 'dsh-hcb', version: '0.14.0' },
  { name: 'testatum', version: '0.2.0' },
  { name: 'dsh-policy-ledger', version: '0.3.2' },
  { name: 'dsh-score', version: '0.2.32' },
  { name: 'dsh-auto-review', version: '0.15.6' },
  { name: 'dsh-permission-rules', version: '0.8.9' },
  { name: 'dsh-defend', version: '0.4.0' },
  { name: 'dsh-security-pack', version: '3.0.5' },
  { name: 'dsh-observe', version: '0.2.32' },
  { name: 'dsh-standards', version: '1.7.0' },
  { name: 'dsh-plugin-guide', version: '0.5.12' },
  { name: 'dsh-clinic', version: '0.8.2' },
  { name: 'dsh-memento', version: '0.5.35' },
  { name: 'dsh-library', version: '0.4.0' },
  { name: 'dsh-session-sync', version: '0.3.9' },
  { name: 'dsh-codemod', version: '3.0.4' },
  { name: 'dsh-mask', version: '0.2.31' },
  { name: 'dsh-check-pack', version: '0.2.6' },
  { name: 'dsh-reach', version: '0.1.29' },
  { name: 'dsh-budget', version: '0.4.30' }
]

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const COLLECTED_AT = process.env.COLLECTED_AT || '2026-12-17T00:00:00Z'
const REGISTRY = 'https://registry.npmjs.org'

// Pinned source revision for HCB. Refs point at commit-pinned files and record
// their SHA-256, so consumers can re-fetch and verify the evidence. A local HCB
// checkout (PEX_HCB_DIR or ../dsh-hcb) supplies the files and can resolve HEAD;
// otherwise the files are fetched at the pinned commit.
const HCB_DIR = process.env.PEX_HCB_DIR || (existsSync(join(ROOT, '..', 'dsh-hcb')) ? join(ROOT, '..', 'dsh-hcb') : null)
const HCB_REF = resolveHcbRef({ hcbDir: HCB_DIR })

const ADVISORY_FEED_REF = process.env.PEX_ADVISORY_FEED_REF || 'a586914be9837e99b77ddac4ec5c2d9afd07db5b'
const ADVISORY_FEED_PATH = 'advisories.json'
const ADVISORY_FEED_PAGE = `https://github.com/PerryLink/dsh-advisory-feed/blob/${ADVISORY_FEED_REF}/${ADVISORY_FEED_PATH}`
const ADVISORY_FEED_RAW = `https://raw.githubusercontent.com/PerryLink/dsh-advisory-feed/${ADVISORY_FEED_REF}/${ADVISORY_FEED_PATH}`

const sha256Hex = (text) => createHash('sha256').update(text).digest('hex')

async function fetchText(url, label) {
  let lastError
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return await response.text()
    } catch (error) {
      lastError = error
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 1000 * attempt))
    }
  }
  throw new Error(`${label}: fetch failed (${lastError?.message || lastError})`)
}

async function loadSource({ label, envVar, localCandidates, rawUrl }) {
  if (process.env[envVar]) {
    const override = process.env[envVar]
    if (/^https?:\/\//.test(override)) return fetchText(override, label)
    return readFileSync(override, 'utf8')
  }
  for (const candidate of localCandidates) {
    if (candidate && existsSync(candidate)) return readFileSync(candidate, 'utf8')
  }
  return fetchText(rawUrl, label)
}

async function loadHcbFile(relativePath) {
  if (relativePath === 'data/matrix.json' && process.env.PEX_HCB_MATRIX) {
    const override = process.env.PEX_HCB_MATRIX
    if (/^https?:\/\//.test(override)) return fetchText(override, 'dsh-hcb matrix')
    return readFileSync(override, 'utf8')
  }
  if (HCB_DIR) return readFileSync(join(HCB_DIR, relativePath), 'utf8')
  return fetchText(hcbRawUrl(HCB_REF, relativePath), `dsh-hcb ${relativePath}`)
}

const hcb = await loadHcbSnapshot({ ref: HCB_REF, readFile: loadHcbFile })
const hcbRows = hcb.declaredRows

const advisoriesText = await loadSource({
  label: 'dsh-advisory-feed',
  envVar: 'PEX_ADVISORY_FEED',
  localCandidates: [join(ROOT, '..', 'dsh-advisory-feed', ADVISORY_FEED_PATH)],
  rawUrl: ADVISORY_FEED_RAW
})
const advisoriesSha = sha256Hex(advisoriesText)
const advisoryFeed = JSON.parse(advisoriesText)
if (advisoryFeed.feed_id !== 'dsh-advisory-feed' || !advisoryFeed.snapshot_date) {
  throw new Error('advisory feed is missing feed_id/snapshot_date')
}
const advisoryFeedRef = {
  project: 'dsh-advisory-feed',
  type: 'advisory-feed',
  id: `advisories.json@${advisoryFeed.snapshot_date}`,
  url: ADVISORY_FEED_PAGE,
  sha256: advisoriesSha,
  checked_at: COLLECTED_AT
}

const sortRefs = (refs) =>
  refs.sort((a, b) =>
    `${a.project}:${a.type}:${a.id}`.localeCompare(`${b.project}:${b.type}:${b.id}`)
  )

// Targets: the 20 pinned PerryLink sample versions plus every exact
// name@version referenced by HCB — the 143 declared-compatibility rows and the
// union of runtime rows across the runtime hosts. HCB runtime rows are a
// separate dataset; they are used as additional targets, never merged into a
// declared row or treated as a compatibility verdict.
const targets = new Map()
for (const spec of [...PACKAGES, ...hcbTargets(hcb)]) {
  targets.set(`${spec.name}@${spec.version}`, spec)
}

function normalizeRepo(repository) {
  if (!repository) return undefined
  let url = typeof repository === 'string' ? repository : repository.url
  if (!url) return undefined
  url = url.replace(/^git\+/, '').replace(/\.git$/, '')
  if (url.startsWith('git@github.com:')) url = 'https://github.com/' + url.slice('git@github.com:'.length)
  if (url.startsWith('git://')) url = 'https://' + url.slice('git://'.length)
  if (!/^https?:\/\//.test(url)) return undefined
  return url
}

function normalizeMaintainers(list) {
  if (!Array.isArray(list)) return undefined
  const out = []
  const seen = new Set()
  for (const item of list) {
    const name = typeof item === 'string' ? item : item?.name
    if (typeof name !== 'string' || !name || seen.has(name)) continue
    seen.add(name)
    out.push({ name, url: `https://www.npmjs.com/~${encodeURIComponent(name)}` })
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

async function collect(name, version) {
  const response = await fetch(`${REGISTRY}/${encodeURIComponent(name)}`)
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`)
  const packument = await response.json()
  const manifest = packument.versions?.[version]
  if (!manifest) throw new Error(`${name}@${version}: missing manifest`)

  const license =
    typeof manifest.license === 'string'
      ? manifest.license
      : manifest.license?.type || 'NOASSERTION'

  const engines = {}
  if (manifest.engines?.node) engines.node = manifest.engines.node
  if (manifest.engines?.dsh) engines.dsh = manifest.engines.dsh

  const repoUrl = normalizeRepo(manifest.repository)
  const source = {
    registry: 'npm',
    tarball_url: manifest.dist?.tarball,
    integrity: manifest.dist?.integrity,
    published_at: packument.time?.[version],
    ...(repoUrl ? { repo_url: repoUrl } : {}),
    // The schema requires repo_url whenever commit is present; only record
    // npm's gitHead when the manifest also carries a usable repository URL.
    ...(manifest.gitHead && repoUrl ? { commit: manifest.gitHead, commit_source: 'npm_gitHead' } : {})
  }

  const refs = [
    advisoryFeedRef,
    ...buildHcbRefs({ name, version, snapshot: hcb, checkedAt: COLLECTED_AT })
  ]

  const record = {
    schema_version: '0.1',
    kind: 'plugin_evidence',
    id: `pex:${name}@${version}`,
    subject: { name, version },
    source,
    license: { spdx: license, source: 'registry' },
    ...(normalizeMaintainers(manifest.maintainers || packument.maintainers)
      ? { maintainers: normalizeMaintainers(manifest.maintainers || packument.maintainers) }
      : {}),
    ...(Object.keys(engines).length ? { engines } : {}),
    links: [
      {
        type: 'registry',
        url: `https://www.npmjs.com/package/${name}`,
        retrieved_at: COLLECTED_AT
      }
    ],
    refs: sortRefs(refs),
    yank:
      manifest.deprecated !== undefined
        ? { status: 'deprecated', source: 'npm', reason: String(manifest.deprecated) }
        : { status: 'active', source: 'npm' },
    review: { status: 'unreviewed' },
    collected_at: COLLECTED_AT
  }
  record.record_hash = recordHash(record)
  return record
}

const records = []
for (const spec of targets.values()) {
  records.push(await collect(spec.name, spec.version))
}

for (const record of records) {
  const dir = join(ROOT, 'records', record.subject.name)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${record.subject.version}.json`), JSON.stringify(record, null, 2) + '\n')
}

const sources = {
  schema_version: '0.1',
  generated_at: COLLECTED_AT,
  hcb: hcbSourceDocument(hcb, COLLECTED_AT),
  advisory_feed: {
    repository: 'https://github.com/PerryLink/dsh-advisory-feed',
    commit: ADVISORY_FEED_REF,
    path: ADVISORY_FEED_PATH,
    sha256: advisoriesSha,
    snapshot_date: advisoryFeed.snapshot_date,
    generated_at: advisoryFeed.generated_at ?? null,
    advisories: Array.isArray(advisoryFeed.advisories) ? advisoryFeed.advisories.length : null
  }
}
writeFileSync(join(ROOT, 'sources.json'), JSON.stringify(sources, null, 2) + '\n')

const feedDir = join(ROOT, 'feeds', 'v0.1')
const result = buildFeed(records, feedDir, `${COLLECTED_AT}`)
if (!result.ok) {
  console.error(result.errors.join('\n'))
  process.exit(1)
}
console.log(
  `Collected ${records.length} package records (${hcbRows.length} HCB declared rows, ${hcb.runtimeBySpec.size} runtime name@version identities, ${PACKAGES.length} PerryLink sample pins); wrote ${feedDir} and sources.json`
)
console.log(JSON.stringify(result, null, 2))
