# Contributing to Migration Checker

Use Node.js 24 and run `npm ci` followed by `npm test`. Keep examples synthetic. For sensitive reports, follow [SECURITY.md](SECURITY.md).

## Changing a rule

1. Add the smallest pair of SQL statements that reproduces the problem to `engine.test.js`. Include a pair that should be independent and check both branch orders.
2. Update the analysis in `engine.js` and the explanation in `fixtures.js`. Mark unsupported cases as partial when the checker cannot determine the effect.
3. Keep rule IDs stable. Check the CLI, redaction and report schema when changing output. Update the coverage matrix when behavior changes.
4. Open a pull request describing the old result, new result and limits. Include the tests you ran.

The browser worker and CLI use the same engine. The hosted interface is maintained separately.
