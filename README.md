# Plugin Evidence Exchange

> Verifiable evidence for DeepSeek Harness plugins, one record per name@version.

**Independent and unofficial. Not affiliated with, sponsored by, or endorsed by DeepSeek.**
DeepSeek and DeepSeek Harness are trademarks of their respective owners. This project is unrelated to Harness, Inc.

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Data: CC-BY-4.0](https://img.shields.io/badge/data-CC--BY--4.0-green.svg)](LICENSE-DATA)

## Status

**v0.1.0 — schema, CLI and a 20-record sample feed.** This is a preview. It is not a directory, not a ranking, and not a safety score. The sample records cover 20 publicly published npm packages maintained by PerryLink. The 150-record target and external adoption are planned for a later release.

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
| `yank` / `review` | Lifecycle and review status, not a security verdict |
| `record_hash` | SHA-256 of the canonical record without this field |

The sample feed includes 20 records, all `review.status: unreviewed`. Missing optional fields mean **not collected/unknown**, not safe. A missing `engines.dsh` means the package did not declare one; it does not assert compatibility.

## Coverage (not a score)

`verify` prints eight booleans: license known, maintainers present, `engines.dsh` declared, integrity present, repo+commit present, SBOM reference, provenance reference, scan-or-audit reference. They show **field coverage only**. They are not weighted and must not be read as safety or quality.

## Why not another directory

Directories already solve discovery and install UI. This project is a **data layer**: per-version, hashed, static and reusable. A directory can consume the feed by `name@version`; this project does not ask for integration and does not copy directory data.

## Relations

- **Host Compatibility Baseline** (`dsh-hcb` / `dsh-standards`) — compatibility evidence referenced through `refs`.
- **Harness Safety Bench** / **Harness Reliability Bench** — harness-level benchmarks; only environment context, never plugin verdicts.
- **Plugin Advisory Database** (planned) — advisory source of truth; referenced via `advisories` and `advisory_feed`; this project does not judge affected ranges.
- **testatum / dsh-policy-ledger** — SBOM/install-audit references, not reimplemented here.

## Constraints and limitations

- Records describe public metadata at `collected_at`; they can become stale.
- npm metadata is self-declared; integrity proves content identity, not safety.
- No signature is produced in v0.1; the feed is anchored by a Git release and `records_sha256`, and `verify-feed` checks that anchor.
- This is not a vulnerability database. For advisories, see the planned Plugin Advisory Database or the plugin author.

## Roadmap

- v0.1: schema, CLI, 20 sample records, static feed.
- v0.2: 150+ records, an external consumer, corrective PR flow, `refs` to HCB.
- v0.3: signed release/feed metadata and optional external verification.

## Contributing

Open an issue or PR with a source URL, collection time and CLI output. Do not include private data, email addresses, tokens or plugin tarballs. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

- Code: [Apache-2.0](LICENSE)
- Records, feeds, schemas, documentation: [CC-BY-4.0](LICENSE-DATA)

## Citation

See [CITATION.cff](CITATION.cff).
