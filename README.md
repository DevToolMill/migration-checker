# Migration Checker

Migration Checker reviews PostgreSQL changes across two branches before you merge. It runs in the browser, as a standalone HTML file or from the command line. It needs no database connection or account.

[DevToolMill](https://github.com/DevToolMill) · [Requirements](./SRS.md) · [CI example](./ci.yml)

This repository owns the analysis engine, command-line interface, browser worker, fixtures and report format. The [DevToolMill website](https://github.com/DevToolMill/devtoolmill) hosts the browser interface and builds the offline edition.

## Try the included example

With Node.js 24 and npm installed, run these commands from the repository root.

```sh
npm ci
npm test
node cli.js billing.sql pricing.sql
```

The expected result is **M01** and exit code 1. Billing adds `accounts.plan` as text while pricing adds the same column as an integer. In the browser, change the second column to `region` and rerun to see the difference.

## Review

Export only migration files unique to each branch. Check shared history separately. Supply UTF-8 SQL files with distinct names on each side in application order. Remove a file with × or change order with the arrows. Click a filename to edit it. Changing input discards findings. Clear all drops references to inputs and reports. Clipboard and downloaded files are separate.

```sh
node cli.js billing.sql pricing.sql
node cli.js --a billing.sql --b pricing.sql --format markdown --redact
node cli.js --a first.sql second.sql --b other.sql --format json
node cli.js --help
node cli.js --version
```

The included pair returns 1 because both define accounts.plan. Text is the default. Exit 0 means no supported overlaps with full tracked coverage, 1 means overlap even with skips, 2 means only skipped coverage, bad input, timeout or failure. The report is on stdout and failures on stderr. JSON v1 follows report-v1.schema.json and contracts.d.ts. Stable A and B represent input order. UI branch nicknames are display-only. CLI --redact replaces names consistently within one report. It retains structure and positions. Check the output before sharing. For read-only CI use ci.yml on a trusted ref with explicit exported inputs. Its example intentionally fails on M01. Do not point checkout at an untrusted contributor ref.

## Coverage matrix

| Rule | Signals | Important boundaries |
| --- | --- | --- |
| M01 | Competing relation names, duplicate added columns, rename destinations, named constraints | Matching definitions can still fail twice. Conditional guards lower confidence. |
| M02 | Drop or rename against an old name, including simple index reads | No catalog lookup, cascade expansion or alias tracking. |
| M03 | Concurrent writes to type, nullability or default and order-dependent reads | Review manually. The engine cannot infer the final schema. |

Unqualified names use public. Tables and indexes share a namespace. Column and named constraint scopes are table-local. Different schemas and pairs of pure readers do not conflict. Coverage counts tracked accesses, including table reads. Order is preserved for review without simulating prior statements. CREATE TABLE tracks the relation definition as a whole. Complex expressions, constraints, partial indexes, concurrent operations, search path changes, procedures, triggers, dynamic SQL, transactions, data changes and views require manual review. Some unsupported subclauses can go unrecognized. Test both orders in a disposable database under your control. Preserve already applied migrations.

## Architecture

* The browser fetches a fingerprinted worker only on comparison. The build replaces the pinned wrapper's eager initialization with explicit loadModule using embedded WASM bytes. Review that integration on parser updates.
* UI maintains per-side read tokens and a comparison generation. Workers are destroyed at completion, cancellation and failure. Offline HTML uses a Blob worker. CLI uses a bounded reader in a separate Node worker. Both use engine.js, fixtures.js and format.js.
* The AST adapter uses libpg-query 18.3.0 and UTF-8 statement spans. Byte offsets are zero-based, end exclusive, and line, column and statement are one-based per file. Browser paste normalizes line endings. File inputs retain CRLF until edited. A leading UTF-8 BOM is stripped on import.
* Operations represent a single access. Table reads accompany column changes and index builds. Renames produce removal and creation. Names compare as separate fields. Private canonical JSON omits AST locations and retains definition details. Raw ASTs and literals are excluded from reports. A bounded nested loop compares at most 160,000 operation pairs in source order, stably grouped by severity.
* Each branch allows 128 KiB, 200 statements and 400 operations. Comparisons allow 500 findings and 12 seconds. Reduce large batches while retaining all relevant pairs.
