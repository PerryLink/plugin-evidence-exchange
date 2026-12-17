# Changelog

## Unreleased — 2026-12-17 — 163 records with HCB and advisory-feed refs

- Collector now writes 163 exact `name@version` records: 143 rows from the HCB
  declared-compatibility matrix (`PerryLink/dsh-hcb` `data/matrix.json` at commit
  `13615322be4f779406208adf6f6e917a780d6e3d`, 143 rows) plus the 20 pinned PerryLink
  sample versions.
- Every record gains the optional schema 0.1 `refs` field:
  - one `advisory-feed` ref to `dsh-advisory-feed` `advisories.json` at commit
    `a586914be9837e99b77ddac4ec5c2d9afd07db5b` (snapshot `2026-12-17`, 36 entries,
    0 plugin-specific CVEs; file SHA-256
    `d8f5f8d1d017589d5b9c1db2f07633264af3dcc5142d31a04b491f0bc82a2f25`);
  - one `hcb-row` ref for each of the 143 HCB row targets, bound to the exact
    `name@version` and the pinned HCB matrix file (SHA-256
    `75ed12d679f3ff57fb315ffe7cb062935212b1f75f69d6ba4a33f0f1955ac005`).
  Refs carry `project`, `type`, `id`, `url`, `sha256` and `checked_at`.
- An advisory-feed ref records the snapshot checked; it does not assert that the
  package has an advisory. HCB row refs are the declared-compatibility rows; HCB
  runtime-tested rows (including the 0.3.0-rc.3 run) are not in the public matrix
  yet and are not referenced.
- Collector only records npm `gitHead` when a repository URL is present (the
  schema requires `repo_url` with `commit`). No schema version or existing record
  field shape changed; records without `refs` remain valid.
- Feed rebuilt with 163 records; tests expanded with refs coverage and legacy
  no-refs validation. No external adoption or external consumer is claimed.

## 0.1.0 — 2026-12-14

- Initial schema `0.1` for per-version plugin evidence.
- CLI: `validate`, `verify`, `diff`, `summary`, `build`.
- Static feed format (JSONL + index + CSV) and collector for public npm metadata.
- 20 sample records for PerryLink-maintained packages.
- No safety score, no directory UI, no code scanning.
