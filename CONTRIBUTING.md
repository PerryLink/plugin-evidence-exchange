# Contributing

This project records public, verifiable facts about plugin versions. Corrections and new records are welcome.

## What to send

- A new record or a correction for an exact `name@version`.
- Always include: source URL, collection time, `plugin-evidence-exchange validate` output.
- For a correction, explain which field is wrong and link to the public evidence.
- One pull request per package/version (the initial sample set is allowed as one PR).

## Rules

1. No private data, email addresses, tokens, unpublished packages or tarball binaries.
2. Only public npm/GitHub metadata and public evidence URLs.
3. Do not add a safety score, ranking or endorsement. `review` means a human looked at the metadata, not that the package is safe.
4. Do not copy directory data (dshbase/dsh.so/awesome) wholesale; cite the original source URL and collect the fact yourself.
5. A correction should use a new record with `supersedes` pointing at the previous `record_hash`; do not silently rewrite history.
6. By contributing, you agree to Apache-2.0 for code and CC-BY-4.0 for data/documentation.

## Local check

```sh
plugin-evidence-exchange validate feeds/v0.1/evidence.jsonl
plugin-evidence-exchange verify records/<name>/<version>.json --online
plugin-evidence-exchange diff records/<name>/<version>.json records/<name>/<version>.json
```

## Review

`review.status: reviewed` is set by a maintainer after checking the record fields against the source. It is not a security certification and does not imply the plugin is safe.
