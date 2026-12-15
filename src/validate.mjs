import { readFileSync } from 'node:fs'
import { recordHash } from './canonical.mjs'

const VERSION_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/
const HASH_RE = /^sha256:[0-9a-f]{64}$/
const SRI_DIGEST_BYTES = { sha1: 20, sha256: 32, sha384: 48, sha512: 64 }
const RECORD_SCHEMA = JSON.parse(
  readFileSync(new URL('../schema/evidence-0.1.schema.json', import.meta.url), 'utf8')
)

export const YANK_STATUSES = ['active', 'deprecated', 'yanked', 'unknown']
export const REVIEW_STATUSES = ['unreviewed', 'pending', 'reviewed', 'flagged', 'stale']

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isHttpUrl(value) {
  return typeof value === 'string' && /^https?:\/\//.test(value)
}

export function isValidSri(value) {
  if (typeof value !== 'string') return false
  const tokens = value.trim().split(/\s+/).filter(Boolean)
  if (!tokens.length) return false
  return tokens.every((token) => {
    const dash = token.indexOf('-')
    if (dash <= 0) return false
    const algorithm = token.slice(0, dash)
    const digest = token.slice(dash + 1)
    const expectedBytes = SRI_DIGEST_BYTES[algorithm]
    if (!expectedBytes) return false
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(digest)) return false
    const decoded = Buffer.from(digest, 'base64')
    if (decoded.length !== expectedBytes) return false
    return decoded.toString('base64').replace(/=+$/, '') === digest.replace(/=+$/, '')
  })
}

function matchesType(value, type) {
  if (type === 'null') return value === null
  if (type === 'integer') return typeof value === 'number' && Number.isInteger(value)
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value)
  if (type === 'array') return Array.isArray(value)
  if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value)
  return typeof value === type
}

function matchesFormat(value, format) {
  if (typeof value !== 'string') return false
  if (format === 'uri') {
    try {
      return Boolean(new URL(value).protocol)
    } catch {
      return false
    }
  }
  if (format === 'date-time') {
    if (!/^\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$/.test(value)) return false
    return !Number.isNaN(Date.parse(value))
  }
  return true
}

export function validateSchema(value, schema = RECORD_SCHEMA, path = '$') {
  const errors = []
  if (schema?.const !== undefined && value !== schema.const) {
    errors.push(`${path} must equal ${JSON.stringify(schema.const)}`)
    return errors
  }
  if (Array.isArray(schema?.enum) && !schema.enum.includes(value)) {
    errors.push(`${path} must be one of: ${schema.enum.join(', ')}`)
  }
  if (schema?.type !== undefined) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type]
    if (!types.some((type) => matchesType(value, type))) {
      errors.push(`${path} must be ${types.join(' or ')}`)
      return errors
    }
  }
  if (typeof value === 'string') {
    if (typeof schema?.pattern === 'string' && !new RegExp(schema.pattern).test(value)) {
      errors.push(`${path} must match ${schema.pattern}`)
    }
    if (typeof schema?.format === 'string' && !matchesFormat(value, schema.format)) {
      errors.push(`${path} must be a valid ${schema.format}`)
    }
  }
  if (Array.isArray(value)) {
    if (typeof schema?.minItems === 'number' && value.length < schema.minItems) {
      errors.push(`${path} must contain at least ${schema.minItems} item(s)`)
    }
    if (schema?.items) {
      value.forEach((item, index) => {
        errors.push(...validateSchema(item, schema.items, `${path}[${index}]`))
      })
    }
  } else if (value !== null && typeof value === 'object') {
    for (const required of schema?.required || []) {
      if (!Object.hasOwn(value, required)) errors.push(`${path}.${required} is required`)
    }
    const properties = schema?.properties || {}
    if (schema?.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!Object.hasOwn(properties, key)) errors.push(`${path}.${key} is not allowed`)
      }
    }
    for (const [key, childSchema] of Object.entries(properties)) {
      if (Object.hasOwn(value, key)) {
        errors.push(...validateSchema(value[key], childSchema, `${path}.${key}`))
      }
    }
  }
  return errors
}

export function npmTarballUrlIssue(url, name, version) {
  if (typeof name !== 'string' || !name || typeof version !== 'string' || !version) {
    return 'source.tarball_url cannot be checked without a valid subject.name and subject.version'
  }
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return 'source.tarball_url must be a valid URL'
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'registry.npmjs.org' || parsed.port) {
    return 'source.tarball_url must use https://registry.npmjs.org'
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    return 'source.tarball_url must not carry credentials, query or fragment'
  }
  let decoded
  try {
    decoded = decodeURIComponent(parsed.pathname)
  } catch {
    return 'source.tarball_url path is not valid percent-encoding'
  }
  const shortName = name.startsWith('@') ? name.split('/')[1] : name
  const expected = `/${name}/-/${shortName}-${version}.tgz`
  if (decoded !== expected) {
    return `source.tarball_url path must be ${expected}`
  }
  return null
}

export function coverage(record) {
  const checks = {
    license_known: Boolean(record.license?.spdx && record.license.spdx !== 'NOASSERTION'),
    maintainers: Array.isArray(record.maintainers) && record.maintainers.length > 0,
    engines_dsh: Boolean(record.engines?.dsh),
    integrity: Boolean(record.source?.integrity),
    repo_commit: Boolean(record.source?.repo_url && record.source?.commit),
    sbom: Array.isArray(record.sboms) && record.sboms.length > 0,
    provenance: Array.isArray(record.provenance) && record.provenance.length > 0,
    scan_or_audit:
      (Array.isArray(record.scans) && record.scans.length > 0) ||
      (Array.isArray(record.audits) && record.audits.length > 0)
  }
  return {
    version: 1,
    checks,
    count: Object.values(checks).filter(Boolean).length,
    note: 'field coverage only; not a safety or quality score'
  }
}

export function validateRecord(record) {
  const errors = []
  const add = (message) => errors.push(message)

  if (!isObject(record)) return ['record must be an object']

  if (record.schema_version !== '0.1') add('schema_version must be "0.1"')
  if (record.kind !== 'plugin_evidence') add('kind must be "plugin_evidence"')

  const name = record.subject?.name
  const version = record.subject?.version
  if (typeof name !== 'string' || !name) add('subject.name must be a non-empty string')
  if (typeof version !== 'string' || !VERSION_RE.test(version)) {
    add('subject.version must be an exact semver version (no range, tag or "v" prefix)')
  }
  if (typeof record.id !== 'string' || record.id !== `pex:${name}@${version}`) {
    add('id must equal pex:<subject.name>@<subject.version>')
  }

  if (record.source?.registry !== 'npm') add('source.registry must be "npm"')
  if (!isHttpUrl(record.source?.tarball_url)) {
    add('source.tarball_url must be an http(s) URL')
  } else {
    const issue = npmTarballUrlIssue(record.source.tarball_url, name, version)
    if (issue) add(issue)
  }
  if (typeof record.source?.integrity !== 'string' || !record.source.integrity) {
    add('source.integrity must be an SRI string')
  } else if (!isValidSri(record.source.integrity)) {
    add('source.integrity must be a well-formed SRI string (e.g. sha512-<base64>)')
  }
  if (!record.source?.published_at || Number.isNaN(Date.parse(record.source.published_at))) {
    add('source.published_at must be a valid timestamp')
  }
  if (record.source?.commit !== undefined && !/^[0-9a-f]{40}$/.test(record.source.commit)) {
    add('source.commit must be a 40-character lowercase hex SHA when present')
  }
  if (record.source?.commit !== undefined && !isHttpUrl(record.source?.repo_url)) {
    add('source.repo_url is required when source.commit is present')
  }

  if (typeof record.license?.spdx !== 'string' || !record.license.spdx) {
    add('license.spdx must be a string (use NOASSERTION when unknown)')
  }
  if (!['package.json', 'license_file', 'registry', 'manual', 'none'].includes(record.license?.source)) {
    add('license.source must be package.json, license_file, registry, manual or none')
  }

  if (record.maintainers !== undefined) {
    if (!Array.isArray(record.maintainers)) add('maintainers must be an array')
    else {
      for (const [i, m] of record.maintainers.entries()) {
        if (typeof m?.name !== 'string' || !m.name) add(`maintainers[${i}].name must be a string`)
      }
      const names = record.maintainers.map((m) => m?.name)
      if (new Set(names).size !== names.length) add('maintainers must not contain duplicate names')
    }
  }

  if (record.engines !== undefined) {
    if (!isObject(record.engines)) add('engines must be an object')
    else {
      for (const key of ['dsh', 'node']) {
        if (record.engines[key] !== undefined && typeof record.engines[key] !== 'string') {
          add(`engines.${key} must be a string when present`)
        }
      }
    }
  }

  if (!['active', 'deprecated', 'yanked', 'unknown'].includes(record.yank?.status)) {
    add(`yank.status must be one of ${YANK_STATUSES.join(', ')}`)
  }
  if (!['npm', 'maintainer', 'manual'].includes(record.yank?.source)) {
    add('yank.source must be npm, maintainer or manual')
  }
  if (!REVIEW_STATUSES.includes(record.review?.status)) {
    add(`review.status must be one of ${REVIEW_STATUSES.join(', ')}`)
  }
  if (!record.collected_at || Number.isNaN(Date.parse(record.collected_at))) {
    add('collected_at must be a valid timestamp')
  }
  if (typeof record.record_hash !== 'string' || !HASH_RE.test(record.record_hash)) {
    add('record_hash must be sha256:<64 lowercase hex>')
  } else if (record.record_hash !== recordHash(record)) {
    add('record_hash does not match the record content')
  }

  if (record.refs !== undefined) {
    if (!Array.isArray(record.refs)) add('refs must be an array')
    else {
      for (const [i, ref] of record.refs.entries()) {
        if (!isObject(ref)) add(`refs[${i}] must be an object`)
        else {
          if (typeof ref.project !== 'string') add(`refs[${i}].project must be a string`)
          if (typeof ref.type !== 'string') add(`refs[${i}].type must be a string`)
          if (typeof ref.id !== 'string') add(`refs[${i}].id must be a string`)
          if (!isHttpUrl(ref.url)) add(`refs[${i}].url must be an http(s) URL`)
          if (ref.sha256 !== undefined && !/^[0-9a-f]{64}$/.test(ref.sha256)) {
            add(`refs[${i}].sha256 must be 64 hex characters when present`)
          }
        }
      }
    }
  }

  if (record.advisory_feed !== undefined) {
    if (!isObject(record.advisory_feed)) add('advisory_feed must be an object')
    else {
      if (!isHttpUrl(record.advisory_feed.url)) add('advisory_feed.url must be an http(s) URL')
      if (typeof record.advisory_feed.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(record.advisory_feed.sha256)) {
        add('advisory_feed.sha256 must be 64 lowercase hex characters')
      }
    }
  }

  return errors
}

export function validateRecords(records) {
  const errors = []
  if (!Array.isArray(records) || records.length === 0) {
    return ['records must be a non-empty array']
  }
  const ids = new Set()
  for (const [i, record] of records.entries()) {
    for (const error of validateSchema(record, RECORD_SCHEMA, `records[${i}]`)) errors.push(error)
    for (const error of validateRecord(record)) errors.push(`records[${i}]: ${error}`)
    if (record && typeof record === 'object' && typeof record.id === 'string') {
      if (ids.has(record.id)) errors.push(`duplicate id: ${record.id}`)
      ids.add(record.id)
    }
  }
  return errors
}
