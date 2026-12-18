// HCB source helpers for PEX.
//
// PEX references two HCB datasets pinned to one commit:
//   data/matrix.json                 declared compatibility rows
//   data/runtime/index.json          runtime layer index (0.3.0-rc.2 / rc.3)
//   data/runtime/<host>/matrix.json  runtime rows (install + dump + web boot)
//
// Refs point at the commit-pinned files and record their SHA-256. PEX never
// copies HCB verdicts into a record; a consumer can re-fetch and verify the
// referenced file. The declared and runtime datasets stay separate.
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

export const HCB_REPOSITORY = 'https://github.com/PerryLink/dsh-hcb';
export const HCB_REF = process.env.PEX_HCB_REF || '09c5946440c409b06e809687fa837497fd25d091';
export const HCB_DECLARED_PATH = 'data/matrix.json';
export const HCB_RUNTIME_INDEX_PATH = 'data/runtime/index.json';
export const HCB_PACKAGE_PATH = 'package.json';

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function hcbBlobUrl(ref, relativePath) {
  return `${HCB_REPOSITORY}/blob/${ref}/${relativePath}`;
}

export function hcbRawUrl(ref, relativePath) {
  return `https://raw.githubusercontent.com/PerryLink/dsh-hcb/${ref}/${relativePath}`;
}

export function hcbVersionOf(matrix) {
  return matrix?.runtime?.version || matrix?.environment?.dshVersion || null;
}

function runtimeRowVersion(row) {
  return row?.resolved?.version || row?.install?.attemptedVersion || row?.requestedVersion || null;
}

export function runtimeRowIdentity(row) {
  const name = row?.name || row?.spec || row?.id;
  const version = runtimeRowVersion(row);
  return typeof name === 'string' && typeof version === 'string' ? `${name}@${version}` : null;
}

// Resolve the HCB commit used in refs. An explicit PEX_HCB_REF wins; a local
// git checkout can supply HEAD automatically unless it has uncommitted
// changes (the pinned ref must describe the bytes that were read).
export function resolveHcbRef({ hcbDir = null, envRef = process.env.PEX_HCB_REF, allowDirty = process.env.PEX_HCB_ALLOW_DIRTY === '1' } = {}) {
  if (envRef) return envRef;
  if (!hcbDir) return HCB_REF;
  try {
    const ref = execFileSync('git', ['-C', hcbDir, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const dirty = execFileSync('git', ['-C', hcbDir, 'status', '--porcelain'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (dirty && !allowDirty) {
      throw new Error(`local HCB checkout ${hcbDir} has uncommitted changes; commit them, set PEX_HCB_REF, or set PEX_HCB_ALLOW_DIRTY=1`);
    }
    if (/^[0-9a-f]{40}$/.test(ref)) return ref;
  } catch (error) {
    if (error?.message?.includes('uncommitted changes')) throw error;
  }
  return HCB_REF;
}

// Load the HCB snapshot through a caller-supplied readFile(path) function.
// The caller decides whether bytes come from a local checkout or a pinned raw
// URL. Every runtime matrix SHA-256 is checked against its provenance.json.
export async function loadHcbSnapshot({ ref = HCB_REF, readFile } = {}) {
  if (typeof readFile !== 'function') throw new Error('loadHcbSnapshot requires a readFile(path) function');
  const matrixText = await readFile(HCB_DECLARED_PATH);
  const matrix = JSON.parse(matrixText);
  const declaredRows = (Array.isArray(matrix) ? matrix : matrix.rows || [])
    .filter((row) => typeof row?.name === 'string' && typeof row?.version === 'string')
    .map((row) => ({ name: row.name, version: row.version, identity: `${row.name}@${row.version}` }));
  const declaredBySpec = new Set(declaredRows.map((row) => row.identity));

  const indexText = await readFile(HCB_RUNTIME_INDEX_PATH);
  const index = JSON.parse(indexText);
  const hosts = {};
  const runtimeBySpec = new Map();
  for (const host of Object.keys(index.hosts || {})) {
    const matrixPath = `data/runtime/${host}/matrix.json`;
    const hostMatrixText = await readFile(matrixPath);
    const provenanceText = await readFile(`data/runtime/${host}/provenance.json`);
    const hostMatrix = JSON.parse(hostMatrixText);
    const provenance = JSON.parse(provenanceText);
    const sha256 = sha256Hex(hostMatrixText);
    const recorded = provenance?.files?.['matrix.json']?.sha256 ?? null;
    if (recorded && recorded !== sha256) {
      throw new Error(`runtime matrix sha256 mismatch for ${host}: provenance ${recorded}, actual ${sha256}`);
    }
    const rows = hostMatrix.rows || [];
    const seen = new Set();
    for (const row of rows) {
      const identity = runtimeRowIdentity(row);
      if (!identity) continue;
      const key = `${host}:${identity}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const name = row.name || row.spec || row.id;
      const version = runtimeRowVersion(row);
      if (typeof name !== 'string' || typeof version !== 'string') continue;
      if (!runtimeBySpec.has(identity)) runtimeBySpec.set(identity, []);
      runtimeBySpec.get(identity).push({ host, path: matrixPath, sha256, identity, name, version, status: row.status ?? null });
    }
    hosts[host] = {
      host,
      path: matrixPath,
      sha256,
      rows: rows.length,
      generatedAt: hostMatrix.generatedAt ?? null,
      environment: hostMatrix.environment ?? null,
      provenance
    };
  }

  let version = null;
  try {
    version = JSON.parse(await readFile(HCB_PACKAGE_PATH)).version ?? null;
  } catch {
    // Optional: a snapshot without package.json still works; version stays null.
  }

  return {
    repository: HCB_REPOSITORY,
    ref,
    version,
    declared: {
      path: HCB_DECLARED_PATH,
      sha256: sha256Hex(matrixText),
      rows: declaredRows.length,
      latestHost: matrix.latestHost ?? null,
      generatedAt: matrix.generatedAt ?? null,
      evidenceUpdatedAt: matrix.evidenceUpdatedAt ?? null
    },
    runtime: {
      indexPath: HCB_RUNTIME_INDEX_PATH,
      indexSha256: sha256Hex(indexText),
      latestHost: index.latestHost ?? null,
      hosts
    },
    declaredRows,
    declaredBySpec,
    runtimeBySpec
  };
}

export function sortHcbRefs(refs) {
  return refs.sort((a, b) => {
    const left = `${a.project}:${a.type}:${a.id}`;
    const right = `${b.project}:${b.type}:${b.id}`;
    return left.localeCompare(right);
  });
}

export function hcbRowRef({ ref, sha256, identity, checkedAt }) {
  return {
    project: 'dsh-hcb',
    type: 'hcb-row',
    id: identity,
    url: hcbBlobUrl(ref, HCB_DECLARED_PATH),
    sha256,
    checked_at: checkedAt
  };
}

export function hcbRuntimeIndexRef({ ref, sha256, latestHost, checkedAt }) {
  return {
    project: 'dsh-hcb',
    type: 'hcb-runtime-index',
    id: `runtime-index@${latestHost}`,
    url: hcbBlobUrl(ref, HCB_RUNTIME_INDEX_PATH),
    sha256,
    checked_at: checkedAt
  };
}

export function hcbRuntimeRowRef({ ref, host, sha256, identity, checkedAt }) {
  return {
    project: 'dsh-hcb',
    type: 'hcb-runtime-row',
    id: `${host}/${identity}`,
    url: hcbBlobUrl(ref, `data/runtime/${host}/matrix.json`),
    sha256,
    checked_at: checkedAt
  };
}

// HCB refs for one record. Declared rows and runtime rows are independent
// datasets: a name@version can have one, the other, or both.
export function buildHcbRefs({ name, version, snapshot, checkedAt }) {
  const identity = `${name}@${version}`;
  const refs = [];
  if (snapshot.declaredBySpec.has(identity)) {
    refs.push(hcbRowRef({ ref: snapshot.ref, sha256: snapshot.declared.sha256, identity, checkedAt }));
  }
  const runtimeEntries = snapshot.runtimeBySpec.get(identity) || [];
  if (runtimeEntries.length) {
    refs.push(hcbRuntimeIndexRef({
      ref: snapshot.ref,
      sha256: snapshot.runtime.indexSha256,
      latestHost: snapshot.runtime.latestHost,
      checkedAt
    }));
    for (const entry of runtimeEntries) {
      refs.push(hcbRuntimeRowRef({
        ref: snapshot.ref,
        host: entry.host,
        sha256: entry.sha256,
        identity,
        checkedAt
      }));
    }
  }
  return refs;
}

// Rewrite-friendly source metadata stored at the repo root as sources.json.
export function hcbSourceDocument(snapshot, collectedAt) {
  const hosts = Object.keys(snapshot.runtime.hosts).sort().map((host) => {
    const record = snapshot.runtime.hosts[host];
    const environment = record.environment || {};
    return [host, {
      path: record.path,
      sha256: record.sha256,
      rows: record.rows,
      generatedAt: record.generatedAt,
      source: record.provenance?.source ?? null,
      environment: {
        platform: environment.platform ?? null,
        os: environment.os ?? null,
        arch: environment.arch ?? null,
        template: environment.template ?? null,
        dshVersion: environment.dshVersion ?? null,
        node: environment.node ?? null
      }
    }];
  });
  return {
    repository: snapshot.repository,
    commit: snapshot.ref,
    version: snapshot.version,
    collected_at: collectedAt,
    declared: {
      path: snapshot.declared.path,
      sha256: snapshot.declared.sha256,
      rows: snapshot.declared.rows,
      latestHost: snapshot.declared.latestHost,
      generatedAt: snapshot.declared.generatedAt,
      evidenceUpdatedAt: snapshot.declared.evidenceUpdatedAt
    },
    runtime: {
      index: {
        path: snapshot.runtime.indexPath,
        sha256: snapshot.runtime.indexSha256,
        latestHost: snapshot.runtime.latestHost
      },
      hosts: Object.fromEntries(hosts)
    }
  };
}

// All exact name@version targets referenced by HCB (declared + runtime union).
export function hcbTargets(snapshot) {
  const targets = new Map();
  for (const row of snapshot.declaredRows) targets.set(row.identity, { name: row.name, version: row.version });
  for (const [identity, entries] of snapshot.runtimeBySpec) {
    if (!targets.has(identity)) {
      const [entry] = entries;
      targets.set(identity, { name: entry.name, version: entry.version });
    }
  }
  return [...targets.values()];
}
