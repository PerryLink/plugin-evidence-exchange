# Security policy

This project is a data layer, not a vulnerability database and not an official DeepSeek channel.

## Reporting

- A problem in a **plugin**: contact the plugin author or use the planned Plugin Advisory Database. Do not open a public issue with an exploit.
- A problem in **DeepSeek Harness**: use DeepSeek's own security/contact channel when available.
- A problem in **this project** (wrong data, leaked private information, unsafe collector behavior): open a GitHub Security Advisory on this repository.

## Data rules

- No real credentials, private repository data, emails or production logs in records.
- `verify --online` downloads a tarball only to compute its hash; it does not unpack, install or execute it.
- The collector reads public npm metadata only.
- `record_hash` proves the record content was not changed; it does not prove the source claims are true.

## Non-claims

This project is independent and unofficial. It is not affiliated with, sponsored by, or endorsed by DeepSeek. It is not a certification, safety score, or vulnerability disclosure service.
