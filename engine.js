import { parse } from "libpg-query";
import { rules } from "./fixtures.js";
export const max = 131072;
const bytes = (s) => new TextEncoder().encode(s);
export function check(ok, msg) {
  if (!ok) throw Error(msg);
}
export function decode(data) {
  check(data.length <= max, "Reduce each branch to 128 KiB.");
  try {
    return new TextDecoder("utf8", { fatal: true, ignoreBOM: false }).decode(
      data,
    );
  } catch {
    throw Error("Expected UTF-8 SQL. Convert the file and retry.");
  }
}
const names = (list) => list?.map((v) => v.String.sval);
const canonical = (x) =>
  JSON.stringify(x, (key, value) => (key === "location" ? undefined : value));
function typeLabel(t) {
  if (!t) return "";
  const parts = names(t.names) || [];
  if (parts[0] === "pg_catalog") parts.shift();
  return (
    (parts.length === 1 &&
    parts[0] === "int4" &&
    t.names.length === 2 &&
    t.names[0].String.sval === "pg_catalog"
      ? "integer"
      : parts.join(".")) +
    (t.typmods ? "(…)" : "") +
    (t.arrayBounds ? "[]" : "")
  );
}
async function branch(files, side) {
  const ops = [],
    skipped = [],
    seen = new Set();
  let total = 0,
    count = 0;
  check(files.length <= 200, "Limit each branch to 200 files.");
  check(files.length, "Supply SQL on both sides.");
  for (const { name, sql } of files) {
    check(
      /^[^/\\\x00-\x1f]+\.sql$/i.test(name),
      "Choose .sql files with simple filenames.",
    );
    check(
      !seen.has(name),
      "Duplicate filename. Rename files to clarify order.",
    );
    seen.add(name);
    const buf = bytes(sql);
    check((total += buf.length) <= max, "Reduce each branch to 128 KiB.");
    check(!sql.includes("\0"), "Remove NUL bytes.");
    let stmts;
    try {
      stmts = (await parse(sql)).stmts;
    } catch {
      throw Error(
        "Branch " +
          side +
          ", file " +
          seen.size +
          ": PostgreSQL parse failed. Check syntax and complexity.",
      );
    }
    check(stmts.length, "Empty or comment-only file on " + side + ".");
    check(
      (count += stmts.length) <= 200,
      "Limit each branch to 200 statements.",
    );
    for (const [i, raw] of stmts.entries()) {
      // PostgreSQL reports UTF-8 bytes, not JS UTF-16 code units.
      const base = raw.stmt_location || 0;
      const endByte = raw.stmt_len ? base + raw.stmt_len : buf.length;
      const before = new TextDecoder("utf8", { ignoreBOM: true }).decode(
        buf.subarray(0, base),
      );
      const lines = before.split("\n");
      const source = {
        side,
        relativeFile: name,
        statement: i + 1,
        line: lines.length,
        column: [...lines.at(-1)].length + 1,
        startByte: base,
        endByte,
      };
      const [tag, x] = Object.entries(raw.stmt)[0];
      const rel = x.relation || {},
        schema = rel.schemaname || "public",
        table = rel.relname;
      const skip = (reason) => skipped.push({ source, reason });
      function add(
        kind,
        objectKind = "relation",
        column,
        definition = x,
        opts = {},
      ) {
        check(ops.length < 400, "Limit each branch to 400 operations.");
        ops.push({
          kind,
          target: {
            objectKind,
            schema,
            table,
            ...(column != null ? { column } : {}),
            ...opts.target,
          },
          source,
          conditional: !!(x.missing_ok || x.if_not_exists || opts.conditional),
          position: ops.length + 1,
          signature: canonical(definition),
          type: typeLabel(definition?.typeName),
          rename: opts.rename,
        });
      }
      function column(c) {
        if (
          c?.constraints?.some(
            ({ Constraint: k }) =>
              !["CONSTR_NULL", "CONSTR_NOTNULL", "CONSTR_DEFAULT"].includes(
                k.contype,
              ) ||
              (k.raw_expr && !k.raw_expr.A_Const),
          ) ||
          c?.raw_default ||
          c?.typeName?.typmods?.some((m) => !m.A_Const)
        )
          skip("Complex column expression or constraint");
      }
      if (rel.catalogname || rel.relpersistence === "t") {
        skip("Temporary or catalog-qualified relation");
        continue;
      }
      switch (tag) {
        case "CreateStmt":
          add("create");
          for (const e of x.tableElts || [])
            if (e.ColumnDef) column(e.ColumnDef);
            else skip("Table constraint or LIKE");
          if (x.inhRelations || x.partspec || x.partbound || x.ofTypename)
            skip("Inheritance or partition dependency");
          break;
        case "AlterTableStmt":
          if (x.objtype !== "OBJECT_TABLE") {
            skip("Non-table ALTER");
            break;
          }
          add("read");
          for (const { AlterTableCmd: c } of x.cmds) {
            const d = c.def?.ColumnDef,
              k = c.def?.Constraint;
            if (d?.collClause || d?.generated || d?.identity)
              skip("Column generation, identity or collation");
            const options = { conditional: c.missing_ok };
            if (c.behavior === "DROP_CASCADE") skip("CASCADE dependencies");
            switch (c.subtype) {
              case "AT_AddColumn":
                add("create", "column", d.colname, d, options);
                column(d);
                break;
              case "AT_DropColumn":
                add("remove", "column", c.name, c, options);
                break;
              case "AT_AddConstraint":
                if (k?.conname) add("create", "constraint", k.conname, k);
                skip("Constraint dependencies");
                break;
              case "AT_DropConstraint":
                add("remove", "constraint", c.name, c, options);
                skip("Constraint dependencies");
                break;
              case "AT_AlterColumnType":
              case "AT_SetNotNull":
              case "AT_DropNotNull":
              case "AT_ColumnDefault":
                add("write", "column", c.name, d || c, options);
                column(d);
                if (c.subtype === "AT_ColumnDefault" && c.def && !c.def.A_Const)
                  skip("Default expression");
                break;
              default:
                skip(c.subtype);
            }
          }
          break;
        case "IndexStmt":
          add("read");
          if (x.idxname)
            add("create", "relation", null, x, {
              target: { table: x.idxname },
            });
          else skip("Generated index name");
          if (x.whereClause || x.concurrent)
            skip("Index predicate or concurrent build");
          for (const key of new Set(
            [...(x.indexParams || []), ...(x.indexIncludingParams || [])].map(
              (e) => e.IndexElem.name,
            ),
          )) {
            if (key) add("read", "column", key);
            else skip("Index expression");
          }
          break;
        case "RenameStmt": {
          const col = x.renameType === "OBJECT_COLUMN";
          if (
            !["OBJECT_TABLE", "OBJECT_INDEX", "OBJECT_COLUMN"].includes(
              x.renameType,
            ) ||
            !table ||
            (col && x.relationType !== "OBJECT_TABLE")
          ) {
            skip("Other rename");
            break;
          }
          if (col) add("read");
          const obj = col ? "column" : "relation";
          add("remove", obj, x.subname, x, { rename: x.newname });
          add("create", obj, col ? x.newname : null, x, {
            target: col ? {} : { table: x.newname },
            rename: x.subname || table,
          });
          break;
        }
        case "DropStmt":
          if (!["OBJECT_TABLE", "OBJECT_INDEX"].includes(x.removeType)) {
            skip(x.removeType);
            break;
          }
          if (x.behavior === "DROP_CASCADE" || x.concurrent)
            skip("Cascade or concurrency");
          for (const item of x.objects) {
            const p = names(item.List.items);
            if (p.length > 2) skip("Catalog-qualified drop");
            else
              add("remove", "relation", null, x, {
                target: { schema: p.at(-2) || "public", table: p.at(-1) },
              });
          }
          break;
        default:
          skip(
            x.name === "search_path"
              ? "search_path changed. Assuming public."
              : tag,
          );
      }
    }
  }
  return {
    ops,
    coverage: { statements: count, operations: ops.length, skipped },
  };
}
export async function analyze(a, b) {
  const A = await branch(a, "A"),
    B = await branch(b, "B"),
    findings = [];
  for (const l of A.ops)
    for (const r of B.ops) {
      const t = l.target,
        u = r.target;
      if (
        t.schema !== u.schema ||
        t.table !== u.table ||
        t.objectKind !== u.objectKind ||
        t.column !== u.column
      )
        continue;
      const kinds = [l.kind, r.kind];
      if (kinds.every((k) => k === "read")) continue;
      const rule = kinds.every((k) => k === "create")
        ? "M01"
        : kinds.includes("remove")
          ? "M02"
          : "M03";
      const review = rule === "M03" || l.conditional || r.conditional;
      const [why, fix] = rules[rule];
      check(
        findings.length < 500,
        "More than 500 overlaps. Compare smaller batches.",
      );
      findings.push({
        rule,
        severity: review ? "review" : "conflict",
        confidence: review ? "medium" : "high",
        target: t,
        a: l.source,
        b: r.source,
        changeA: l.kind,
        changeB: r.kind,
        typeA: l.type,
        typeB: r.type,
        reason:
          why +
          "." +
          (rule === "M01"
            ? l.signature === r.signature
              ? " Matching definitions."
              : " Different definitions or origins."
            : "") +
          (l.conditional || r.conditional
            ? " Conditional checks may hide disagreement."
            : ""),
        fix,
        limits:
          "Static names only. Existing schema and runtime effects are unknown.",
      });
    }
  findings.sort(
    (x, y) => Number(x.severity === "review") - Number(y.severity === "review"),
  );
  const partial = A.coverage.skipped.length + B.coverage.skipped.length > 0;
  const conflicts = findings.filter((f) => f.severity === "conflict").length;
  return {
    version: 1,
    engineVersion: "1.0.0",
    dialect: "PostgreSQL 18",
    status: partial ? "partial" : findings.length ? "overlap" : "clear",
    coverage: { A: A.coverage, B: B.coverage },
    counts: { conflicts, review: findings.length - conflicts },
    warnings: [
      "Unqualified names assume public. Verify both orders on a disposable database.",
    ],
    findings,
  };
}
