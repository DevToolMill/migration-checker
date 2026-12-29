# Migration Checker

**Find conflicting PostgreSQL migrations before merging two branches.** Compare ordered SQL files locally, without connecting to a database or running the statements.

[DevToolMill](https://github.com/DevToolMill) · [Coverage](#coverage-matrix) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT](LICENSE)

## Try it with Node.js 24

```sh
git clone https://github.com/DevToolMill/migration-checker.git
cd migration-checker
npm ci
npm test
node cli.js billing.sql pricing.sql
```

The example deliberately exits with **1**. Both branches add `accounts.plan`, but billing expects text and pricing expects an integer.

```text
M01 conflict "public"."accounts"."plan" create text vs create integer
A / billing.sql · statement 1 · 1:1 / B / pricing.sql · statement 1 · 1:1
```

Change `plan` to `region` in a copy of `pricing.sql` and compare again. The two additions now have different names and the command exits with **0**.

## Compare your branches

Export only the migrations each branch added since their common ancestor. Keep each branch in application order and use distinct UTF-8 filenames within it. Review edits to shared history separately.

```sh
node cli.js --a first.sql second.sql --b other.sql --format json
node cli.js --a billing.sql --b pricing.sql --format markdown --redact
node cli.js --help
node cli.js --version
```

| Exit | Meaning |
| --- | --- |
| 0 | No overlaps found within complete tracked coverage |
| 1 | At least one overlap, including reports with skipped changes |
| 2 | Incomplete coverage without findings, invalid input, timeout or failure |

Reports go to stdout. Errors go to stderr. Check [JSON v1](report-v1.schema.json) and [TypeScript definitions](contracts.d.ts) for integration details. Redaction replaces names consistently within a report and preserves positions. Inspect the result before sharing.

The [CI example](ci.yml) runs the bundled conflict against trusted code and intentionally fails. Replace the fixture paths with exported files for your project. Keep the checker on a trusted ref.

This repository includes the CLI, analysis engine, browser worker and report formats. The web interface and offline HTML build are maintained separately.

## Coverage matrix

| Rule | Signals | Important boundaries |
| --- | --- | --- |
| M01 | Competing relation names, duplicate added columns, rename destinations, named constraints | Matching definitions can still fail twice. Conditional guards lower confidence. |
| M02 | Drop or rename against an old name, including simple index reads | No catalog lookup, cascade expansion or alias tracking. |
| M03 | Concurrent writes to type, nullability or default and order-dependent reads | Review manually. The engine cannot infer the final schema. |

Unqualified names use public. Tables and indexes share a namespace. Column and named constraint scopes are table-local. Different schemas and pairs of pure readers do not conflict. Coverage counts tracked accesses, including table reads. Order is preserved for review without simulating prior statements. CREATE TABLE tracks the relation definition as a whole. Complex expressions, constraints, partial indexes, concurrent operations, search path changes, procedures, triggers, dynamic SQL, transactions, data changes and views require manual review. Some unsupported subclauses can go unrecognized. Test both orders in a disposable database under your control. Preserve already applied migrations.

## Architecture

* The CLI runs the same analysis as the browser worker. The website bundles WebAssembly for its worker.
* The AST adapter uses libpg-query 18.3.0 and UTF-8 statement spans. Byte offsets are zero-based, end exclusive, and line, column and statement are one-based per file. Browser paste normalizes line endings. File inputs retain CRLF until edited. A leading UTF-8 BOM is stripped on import.
* Operations represent a single access. Table reads accompany column changes and index builds. Renames produce removal and creation. Names compare as separate fields. Private canonical JSON omits AST locations and retains definition details. Raw ASTs and literals are excluded from reports. A bounded nested loop compares at most 160,000 operation pairs in source order, stably grouped by severity.
* Each branch allows 128 KiB, 200 statements and 400 operations. Comparisons allow 500 findings and 12 seconds. Reduce large batches while retaining all relevant pairs.
