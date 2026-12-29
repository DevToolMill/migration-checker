export function redact(report) {
  const map = new Map();
  return JSON.parse(
    JSON.stringify(report, (k, v) => {
      if (
        ![
          "relativeFile",
          "schema",
          "table",
          "column",
          "typeA",
          "typeB",
        ].includes(k) ||
        typeof v !== "string" ||
        !v
      )
        return v;
      if (!map.has(v)) map.set(v, "item_" + (map.size + 1));
      return map.get(v);
    }),
  );
}
export const target = (t) =>
  [t.schema, t.table, t.column]
    .filter((v) => v != null)
    .map((s) => JSON.stringify(s))
    .join(".");
export const locationText = (s) =>
  s.side +
  " / " +
  s.relativeFile +
  " · statement " +
  s.statement +
  " · " +
  s.line +
  ":" +
  s.column;
export function format(r, mode = "markdown") {
  if (mode === "json") return JSON.stringify(r, null, 2);
  const lines = [
    "DevToolMill · " +
      r.status +
      " · " +
      r.findings.length +
      (r.findings.length === 1 ? " overlap" : " overlaps"),
    ...r.warnings,
  ];
  for (const [key, c] of Object.entries(r.coverage)) {
    lines.push(
      key +
        " · " +
        c.operations +
        " operations · " +
        c.skipped.length +
        " skipped",
    );
    for (const s of c.skipped)
      lines.push("Skipped " + s.reason + " at " + locationText(s.source));
  }
  for (const f of r.findings)
    lines.push(
      f.rule +
        " " +
        f.severity +
        " " +
        target(f.target) +
        " " +
        [
          f.changeA + (f.typeA ? " " + f.typeA : ""),
          f.changeB + (f.typeB ? " " + f.typeB : ""),
        ].join(" vs "),
      locationText(f.a) + " / " + locationText(f.b),
      f.reason + " " + f.fix,
    );
  if (mode === "text")
    return lines
      .map((s) =>
        s
          .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, " ")
          .replace(/:{2,}/g, (m) => [...m].join(" "))
          .replaceAll("##[", "# #["),
      )
      .join("\n");
  return lines
    .map(
      (s, i) =>
        (mode === "markdown" ? (i ? "- " : "## ") : "") +
        s
          .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, " ")
          .replace(/[^\p{L}\p{N} .·/]/gu, (c) => "&#" + c.codePointAt(0) + ";"),
    )
    .join("\n");
}
