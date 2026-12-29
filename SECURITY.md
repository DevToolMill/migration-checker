# Reporting a security issue

Use [Report a vulnerability](https://github.com/DevToolMill/migration-checker/security/advisories/new) for confidential reports. If that option is unavailable, ask for a private contact in an issue without describing the vulnerability.

Include the commit, Node.js version, operating system, impact and a minimal synthetic example. Keep credentials, private SQL, filenames and customer data out of reports.

## Running the checker

Install from the committed lockfile. Use a trusted checkout in CI and provide migrations as input files. The checker parses SQL locally without executing it. Reports can contain identifiers and filenames. Use `--redact` and review output before sharing. Treat timeouts, parse errors and partial coverage as requiring manual review.
