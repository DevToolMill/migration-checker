# Release checklist

1. Review changes to rules, coverage, redaction and the [report contract](report-v1.schema.json). Record compatibility changes in the changelog.
2. Update the version in package.json, package-lock.json and the CLI. Verify `node cli.js --version`.
3. In a fresh checkout with Node.js 24, run `npm ci`, `npm audit` and `npm test`. Run the README examples. The bundled pair should return M01 and exit 1.
4. Run the Verify workflow on the intended commit. Review the browser integration against the same commit before updating the website snapshot.
5. After approval, tag the reviewed commit and publish GitHub release notes with the test results, supported changes and limits. The package is private on npm to prevent accidental publication.

For rollback, select the preceding verified commit and restore its lockfile and corresponding website snapshot.
