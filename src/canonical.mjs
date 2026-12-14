import { createHash } from 'node:crypto'

/**
 * Deterministic JSON: object keys sorted, no whitespace.
 * For the value types in this schema this matches JCS output.
 */
export function canonicalize(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(',')}]`
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export function sha256Hex(input) {
  return createHash('sha256').update(input).digest('hex')
}

export function recordHash(record) {
  const { record_hash: _ignored, ...rest } = record
  return `sha256:${sha256Hex(canonicalize(rest))}`
}
