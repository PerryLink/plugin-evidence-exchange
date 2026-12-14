#!/usr/bin/env node
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { recordHash } from '../src/canonical.mjs'
import { buildFeed } from '../src/feed.mjs'

const PACKAGES = [
  'dsh-hcb',
  'testatum',
  'dsh-policy-ledger',
  'dsh-score',
  'dsh-auto-review',
  'dsh-permission-rules',
  'dsh-defend',
  'dsh-security-pack',
  'dsh-observe',
  'dsh-standards',
  'dsh-plugin-guide',
  'dsh-clinic',
  'dsh-memento',
  'dsh-library',
  'dsh-session-sync',
  'dsh-codemod',
  'dsh-mask',
  'dsh-check-pack',
  'dsh-reach',
  'dsh-budget'
]

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const COLLECTED_AT = process.env.COLLECTED_AT || '2026-12-14T00:00:00Z'
const REGISTRY = 'https://registry.npmjs.org'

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

async function collect(name) {
  const response = await fetch(`${REGISTRY}/${encodeURIComponent(name)}`)
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`)
  const packument = await response.json()
  const version = packument['dist-tags']?.latest
  if (!version) throw new Error(`${name}: no latest dist-tag`)
  const manifest = packument.versions?.[version]
  if (!manifest) throw new Error(`${name}@${version}: missing manifest`)

  const license =
    typeof manifest.license === 'string'
      ? manifest.license
      : manifest.license?.type || 'NOASSERTION'

  const engines = {}
  if (manifest.engines?.node) engines.node = manifest.engines.node
  if (manifest.engines?.dsh) engines.dsh = manifest.engines.dsh

  const source = {
    registry: 'npm',
    tarball_url: manifest.dist?.tarball,
    integrity: manifest.dist?.integrity,
    published_at: packument.time?.[version],
    ...(normalizeRepo(manifest.repository) ? { repo_url: normalizeRepo(manifest.repository) } : {}),
    ...(manifest.gitHead ? { commit: manifest.gitHead, commit_source: 'npm_gitHead' } : {})
  }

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
for (const name of PACKAGES) {
  records.push(await collect(name))
}

for (const record of records) {
  const dir = join(ROOT, 'records', record.subject.name)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${record.subject.version}.json`), JSON.stringify(record, null, 2) + '\n')
}

const feedDir = join(ROOT, 'feeds', 'v0.1')
const result = buildFeed(records, feedDir, `${COLLECTED_AT}`)
if (!result.ok) {
  console.error(result.errors.join('\n'))
  process.exit(1)
}
console.log(`Collected ${records.length} package records; wrote ${feedDir}`)
console.log(JSON.stringify(result, null, 2))
