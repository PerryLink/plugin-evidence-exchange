import { createHash } from 'node:crypto'
import { isValidSri, npmTarballUrlIssue } from './validate.mjs'

/**
 * Download the npm tarball for a record and compare its SHA-512 with
 * source.integrity. Only tarballs served by registry.npmjs.org for the exact
 * subject name@version are attempted; this is content integrity, not a
 * signature verification.
 */
export async function verifyOnline(record) {
  const name = record?.subject?.name
  const version = record?.subject?.version
  const url = record?.source?.tarball_url
  const issue = npmTarballUrlIssue(url, name, version)
  if (issue) return { ok: false, reason: issue, url }
  const integrity = record?.source?.integrity
  if (!isValidSri(integrity)) return { ok: false, reason: 'source.integrity is not a valid SRI string', url }
  const tokens = integrity.trim().split(/\s+/)
  if (!tokens.some((token) => token.startsWith('sha512-'))) {
    return { ok: false, reason: 'source.integrity has no sha512 token', url }
  }
  try {
    const response = await fetch(url, { redirect: 'follow' })
    if (!response.ok) return { ok: false, reason: `HTTP ${response.status}`, url }
    if (typeof response.url === 'string' && response.url) {
      let final
      try {
        final = new URL(response.url)
      } catch {
        final = null
      }
      if (
        !final ||
        final.protocol !== 'https:' ||
        final.hostname !== 'registry.npmjs.org' ||
        final.port
      ) {
        return { ok: false, reason: `tarball redirect left registry.npmjs.org (${response.url})`, url }
      }
    }
    const buffer = Buffer.from(await response.arrayBuffer())
    const actual = `sha512-${createHash('sha512').update(buffer).digest('base64')}`
    return {
      ok: tokens.includes(actual),
      actual,
      expected: integrity,
      bytes: buffer.length,
      url
    }
  } catch (error) {
    return { ok: false, reason: error.message, url }
  }
}
