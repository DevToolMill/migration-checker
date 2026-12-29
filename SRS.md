# Migration Checker requirements

## Purpose

Review new PostgreSQL migrations from two parallel branches before merging. A reviewer supplies only changes unique to each branch. Shared history must be reviewed separately. The checker works without a database, account or network connection once the offline file is available.

## Inputs and state

- Accept pasted SQL or ordered UTF-8 .sql files. Preserve file boundaries, support reordering and prevent ambiguous duplicate basenames per branch.
- Reject empty or comment-only files, invalid bytes, NULs and unsupported formats. Limit each side to 128 KiB, 200 statements and 400 operations. Limit the comparison to 500 findings and 12 seconds.
- Changing either input invalidates previous results. Ignore stale reads and worker responses. Support cancellation, reset, retry and confirmation before replacing edits.

## Analysis

Parse PostgreSQL using libpg-query without executing SQL. Compare schema, relation and column fields independently using PostgreSQL identifier semantics. Assume public for unqualified names and mark unmodeled dependencies for manual review.

| ID | Detection | Example |
| --- | --- | --- |
| M01 | Competing creation or rename destination | Both branches add accounts.plan |
| M02 | Removal or rename versus an old-name dependency | An index reads a renamed column |
| M03 | Order-dependent changes | One branch sets a default and the other drops it |

Report both source positions, confidence, severity, explanation and corrective options. Partial coverage remains visible even with findings. A clean report describes supported changes only. The checker cannot infer the production schema.

## Output and privacy

The browser and CLI use the same engine. Reports must be deterministic for identical ordered inputs. Follow [report schema v1](report-v1.schema.json) and [public contracts](contracts.d.ts). Exclude raw SQL, absolute paths and literal values. Identifiers and filenames may be sensitive. Redacted CLI output replaces these consistently.

Exit 1 for any overlap, 2 for partial-only analysis or failure, and 0 for a complete report with no overlaps. Keep SQL in memory and out of URLs, storage, telemetry and network requests.

## Acceptance

Run the engine tests and the browser suite against an extracted release. Check keyboard access, narrow screens, reduced motion, downloads, clipboard fallback, source navigation and offline operation. See [release checks](RELEASE.md), [deployment](DEPLOY.md) and [contributing](CONTRIBUTING.md).
