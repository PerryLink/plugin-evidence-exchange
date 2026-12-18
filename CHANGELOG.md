# Changelog

## 0.2.0 — 2026-12-18 — HCB runtime refs and 275 records

- **HCB pin moved** from the declared-only snapshot at commit
  `13615322be4f779406208adf6f6e917a780d6e3d` to HCB 0.16.0 at commit
  `09c5946440c409b06e809687fa837497fd25d091`, and now references HCB's
  separate runtime layer as well: `data/runtime/index.json` and the
  `data/runtime/0.3.0-rc.2|0.3.0-rc.3/matrix.json` files. Hashes are recorded
  in `sources.json`.
- **Runtime rows ingested as evidence targets**: 116 runtime `name@version`
  identities are joined with the 143 declared rows and the 20 pinned PerryLink
  sample versions (4 samples overlap the runtime set), producing **275 records
  across 218 packages**. The declared matrix and runtime layer are not merged;
  runtime rows are additional evidence targets, not compatibility verdicts.
- **Refs** (all covered by `record_hash`):
  - 275 records carry the advisory-feed ref (`advisories.json@2026-12-17`)
    and 143 declared-row targets carry one `hcb-row` ref;
  - 116 runtime targets carry one `hcb-runtime-index` ref plus one or two
    `hcb-runtime-row` refs (`<host>/<name>@<version>`), 163 host-row refs in
    total across 0.3.0-rc.2 and 0.3.0-rc.3;
  - 16 sample-only records carry only the advisory-feed ref.
- **`sources.json`** records the HCB repository/commit/version, declared and
  runtime file SHA-256 values, runtime provenance source and platform, and the
  advisory-feed pin.
- **Refresh**: the collector reads a local HCB checkout via `PEX_HCB_DIR` and
  resolves its clean git HEAD when `PEX_HCB_REF` is unset; otherwise it uses the
  pinned commit. `node scripts/refresh-hcb-refs.mjs` (npm `refresh:hcb`)
  rewrites HCB refs for existing records without re-fetching npm metadata.
- **Tests**: 20 pass, including ref coverage (275 advisory; 143 declared; 116
  runtime-index; 163 runtime-row), legacy no-refs validation and sources.json
  pins. Feed validates and verifies at 275 records.
- **Limits unchanged and explicit**: runtime evidence is WSL2/Linux x64,
  `web` template, install + dump-config + web boot only; Windows/macOS runtime
  evidence is absent. External live issues (for example upstream discussion
  [#15866](https://github.com/deepseek-ai/deepseek-harness/discussions/15866))
  are external facts, not records. This is not a security certification or an
  official DeepSeek conclusion, and no external consumer/profile adoption
  (including "10 external profiles") is claimed.
- Version **0.2.0**. Local only: no push, no tag, no npm publish.

## 0.1.0 — 2026-12-14

- Initial schema `0.1` for per-version plugin evidence.
- CLI: `validate`, `verify`, `diff`, `summary`, `build`.
- Static feed format (JSONL + index + CSV) and collector for public npm metadata.
- 20 sample records for PerryLink-maintained packages.
- No safety score, no directory UI, no code scanning.
