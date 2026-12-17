# Plugin Evidence Exchange

> Verifiable evidence for DeepSeek Harness plugins, one record per name@version.

**Independent and unofficial. Not affiliated with, sponsored by, or endorsed by DeepSeek.**
DeepSeek and DeepSeek Harness are trademarks of their respective owners. This project is unrelated to Harness, Inc.

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Data: CC-BY-4.0](https://img.shields.io/badge/data-CC--BY--4.0-green.svg)](LICENSE-DATA)

## Status

**v0.1.0 — schema, CLI and a 163-record feed (2026-12-17 refresh).** This is a preview. It is not a directory, not a ranking, and not a safety score. The feed covers 163 exact `name@version` records: 143 rows from the HCB declared-compatibility matrix and 20 pinned PerryLink sample versions. The 150-record target is met on count; external adoption and a corrective PR flow are still planned.

## The problem

For a plugin at `name@version`, facts are scattered: license, maintainers, engines, npm integrity, git commit, SBOM, provenance, scan results, advisories. Directories often invent their own scores and do not expose reusable per-version evidence.

This project records **facts and references**, each with a source URL and a content hash. A consumer can join on `name@version`, recalculate the record hash, and optionally re-check the npm tarball integrity.

## Scope

**In scope**

- One record per exact `name@version` (npm-published packages in v0.1).
- License, maintainers (public handles only), engines, npm integrity, repository/commit, links.
- References to SBOM/provenance/scan/audit/advisory/compatibility evidence, pinned by URL and hash.
- A deterministic record hash and a static, machine-readable feed.
- A CLI that validates, verifies and diffs records.

**Out of scope**

- A market UI, search backend, installation, ranking or recommendation.
- Executing or scanning plugin code.
- A safety score, certification or endorsement.
- Copying directory data (dshbase/dsh.so/awesome) or inventing missing fields.
- A general package registry or payment system.

## Install

Install from GitHub while the npm registry release is being prepared:

```sh
npm install -g github:PerryLink/plugin-evidence-exchange
plugin-evidence-exchange --version
```

Requires Node.js 22 or newer. No runtime dependencies.

## Quick start

```sh
plugin-evidence-exchange validate feeds/v0.1/evidence.jsonl
plugin-evidence-exchange verify-feed feeds/v0.1
plugin-evidence-exchange verify records/dsh-hcb/0.14.0.json
plugin-evidence-exchange verify records/dsh-hcb/0.14.0.json --online
plugin-evidence-exchange summary feeds/v0.1/evidence.jsonl
plugin-evidence-exchange diff a.json b.json
plugin-evidence-exchange build --records records --out feeds/v0.1
```

`validate` re-checks every record against
[`schema/evidence-0.1.schema.json`](schema/evidence-0.1.schema.json) plus the
semantic rules (exact id, record hash, well-formed SRI, npm registry tarball URL).
`verify-feed <dir>` checks that `index.json`'s `count` and `records_sha256` match
`evidence.jsonl`, so a truncated or edited feed is rejected.

`verify --online` downloads the npm tarball and compares its SHA-512 integrity
with `source.integrity`. It only fetches the exact
`https://registry.npmjs.org/<name>/-/<file>-<version>.tgz` URL for the record's
`subject`, rejects redirects off that host, and requires a well-formed SRI value
containing a `sha512-` token. It does not unpack, install or execute the tarball
and it is content-integrity checking, not signature verification.

`diff` validates both inputs and compares every canonical record field except
`record_hash`, so changes to `maintainers`, `license.source`, `links`,
`source.published_at`, `yank`, `review`, `sboms` or unknown extra fields are
reported, not just a fixed field whitelist.

## Collection sources (2026-12-17)

The feed is reproducible from pinned public sources:

- **npm registry** — exact versions: the 20 pinned PerryLink sample versions plus the `name@version` of each of the 143 HCB rows.
- **HCB** — [`PerryLink/dsh-hcb`](https://github.com/PerryLink/dsh-hcb) `data/matrix.json` (the 143-row declared-compatibility matrix, `latestHost: 0.2.2-rc.3`) at commit `13615322be4f779406208adf6f6e917a780d6e3d`; file SHA-256 `75ed12d679f3ff57fb315ffe7cb062935212b1f75f69d6ba4a33f0f1955ac005`.
- **Advisory feed** — [`PerryLink/dsh-advisory-feed`](https://github.com/PerryLink/dsh-advisory-feed) `advisories.json` at commit `a586914be9837e99b77ddac4ec5c2d9afd07db5b` (snapshot `2026-12-17`, 36 entries, 0 plugin-specific CVEs); file SHA-256 `d8f5f8d1d017589d5b9c1db2f07633264af3dcc5142d31a04b491f0bc82a2f25`.

Run `node collectors/collect-perrylink.mjs` to rebuild records and the feed. `PEX_HCB_MATRIX` and `PEX_ADVISORY_FEED` can point at local copies of those two files; `COLLECTED_AT` pins the snapshot timestamp. Runtime-tested HCB data (including the 0.3.0-rc.3 run) is not yet part of HCB's public declared matrix, so this snapshot references HCB **declaration rows**, not runtime rows.

## Record

See [`schema/evidence-0.1.schema.json`](schema/evidence-0.1.schema.json) and [`records/`](records/).

Key fields:

| Field | Meaning |
|---|---|
| `subject.name` / `subject.version` | Exact npm package and version |
| `source.integrity` | npm SRI integrity |
| `source.repo_url` / `source.commit` | Public repository and commit when available |
| `license` | SPDX identifier (or `NOASSERTION`) and where it came from |
| `maintainers` | Public npm handles only; no emails |
| `engines` | `node` and/or `dsh` ranges when declared |
| `refs` | External evidence refs: `project`, `type`, `id`, `url`, `sha256` and `checked_at`. Current snapshot: one `advisory-feed` ref per record; one `hcb-row` ref per HCB row target |
| `yank` / `review` | Lifecycle and review status, not a security verdict |
| `record_hash` | SHA-256 of the canonical record without this field |

The feed includes 163 records (2026-12-17), all `review.status: unreviewed`. All 163 carry a ref to the advisory-feed snapshot; 143 also carry an `hcb-row` ref for the same `name@version`. An advisory-feed ref records the snapshot checked — it does **not** assert that an advisory exists for the package. Missing optional fields mean **not collected/unknown**, not safe. A missing `engines.dsh` means the package did not declare one; it does not assert compatibility.

## Coverage (not a score)

`verify` prints eight booleans: license known, maintainers present, `engines.dsh` declared, integrity present, repo+commit present, SBOM reference, provenance reference, scan-or-audit reference. They show **field coverage only**. They are not weighted and must not be read as safety or quality.

## Why not another directory

Directories already solve discovery and install UI. This project is a **data layer**: per-version, hashed, static and reusable. A directory can consume the feed by `name@version`; this project does not ask for integration and does not copy directory data.

## Relations

- **Host Compatibility Baseline** (`dsh-hcb` / `dsh-standards`) — declared compatibility evidence referenced through `refs`; the current snapshot pins the 143-row HCB matrix at commit `13615322be4f779406208adf6f6e917a780d6e3d`. Runtime-tested HCB rows are not referenced until they are part of the public matrix.
- **Harness Safety Bench** / **Harness Reliability Bench** — harness-level benchmarks; only environment context, never plugin verdicts.
- **Plugin Advisory Database** — merged into `dsh-advisory-feed` on 2026-12-17; the advisory feed snapshot is referenced through `refs` (and `advisory_feed` remains available in the schema). This project does not judge affected ranges.
- **testatum / dsh-policy-ledger** — SBOM/install-audit references, not reimplemented here.

## Constraints and limitations

- Records describe public metadata at `collected_at`; they can become stale.
- npm metadata is self-declared; integrity proves content identity, not safety.
- No signature is produced in v0.1; the feed is anchored by a Git release and `records_sha256`, and `verify-feed` checks that anchor.
- This is not a vulnerability database. For advisories, see `dsh-advisory-feed` (which merged PADB) or the plugin author.

## Roadmap

- v0.1: schema, CLI, 20 sample records, static feed.
- v0.2 (in progress): 163 records (2026-12-17) with `refs` to HCB rows and the advisory-feed snapshot; external consumer and corrective PR flow still planned.
- v0.3: signed release/feed metadata and optional external verification.

## Contributing

Open an issue or PR with a source URL, collection time and CLI output. Do not include private data, email addresses, tokens or plugin tarballs. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

- Code: [Apache-2.0](LICENSE)
- Records, feeds, schemas, documentation: [CC-BY-4.0](LICENSE-DATA)

## Citation

See [CITATION.cff](CITATION.cff).
