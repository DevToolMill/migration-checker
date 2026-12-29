import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  unlinkSync,
  rmdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import Ajv from "ajv";
import { analyze, decode } from "./engine.js";
import { samples } from "./fixtures.js";
import { redact, format } from "./format.js";
const valid = new Ajv().compile(
  JSON.parse(readFileSync(new URL("./report-v1.schema.json", import.meta.url))),
);
const input = (sql, name = "x.sql") => ({ name, sql });
const compare = (a, b) => analyze([input(a)], [input(b)]);
const add = "alter table t add c int;",
  idx = "create index ix on t(c);";
const cases = [
  ...Object.values(samples).map(([, a, b], i) => [
    a,
    b,
    ["M01", "M02", "", "M03"][i],
  ]),
  [add, add, "M01"],
  [add, "alter table s.t add c int;", ""],
  [add, 'alter table "T" add c int;', ""],
  [add, 'alter table public.t add "c" text;', "M01"],
  ['alter table "a.b" add c text;', "alter table a.b add c text;", ""],
  [idx, "create index ix on u(x);", "M01"],
  [idx, "create index iy on t(c);", ""],
  [idx, "drop table t;", "M02"],
  [idx, "alter table t drop c;", "M02"],
  ["alter table t rename c to x;", "alter table t add x text;", "M01"],
  [
    "alter table t alter c set not null;",
    "alter table t alter c type text;",
    "M03",
  ],
  [add, "alter table t add d text,add c int;", "M01"],
  ["create table ix (c int);", idx, "M01"],
  [idx, "alter table t alter c type bigint;", "M03"],
  [
    "alter table t add constraint k unique(c);",
    "alter table t add constraint k unique(d);",
    "M01",
  ],
];
for (const [i, [a, b, rule]] of cases.entries())
  test("symmetric case " + i, async () => {
    for (const [l, r] of [
      [a, b],
      [b, a],
    ]) {
      const report = await compare(l, r);
      assert(valid(report), JSON.stringify(valid.errors));
      assert.deepEqual(
        report.findings.map((f) => f.rule),
        rule ? [rule] : [],
      );
      assert.deepEqual(report, await compare(l, r));
    }
  });
test("conditional confidence", async () => {
  for (const sql of [
    "alter table t add if not exists c text;",
    "alter table t drop column if exists c;",
  ])
    assert.equal((await compare(add, sql)).counts.review, 1);
});
test("unicode CRLF and skipped statements", async () => {
  const pre = "select 'λ';\r\n-- é\r\n";
  const r = await compare(pre + add, add);
  assert.equal(r.status, "partial");
  assert.equal(r.counts.conflicts, 1);
  assert.deepEqual(r.findings[0].a, {
    side: "A",
    relativeFile: "x.sql",
    statement: 2,
    line: 3,
    column: 1,
    startByte: Buffer.byteLength(pre),
    endByte: Buffer.byteLength(pre + add) - 1,
  });
});
test("unsupported constructs", async () => {
  for (const sql of [
    "do $$ begin perform 1; end $$;",
    "create function f() returns int language sql as $$select 1;$$;",
    "set search_path to q;",
    "create index j on t(lower(c));",
    "begin;commit;",
  ])
    assert.equal((await compare(sql, add)).status, "partial");
});
test("ordered files", async () => {
  const r = await analyze(
    [input(add, "b.sql"), input(add, "a.sql")],
    [input(add)],
  );
  assert.deepEqual(
    r.findings.map((f) => f.a.relativeFile),
    ["b.sql", "a.sql"],
  );
  await assert.rejects(
    analyze([input(add), input(add)], [input(add)]),
    /Duplicate/,
  );
});
test("reject input and operation caps", async () => {
  for (const sql of [
    "",
    "-- note",
    "/* blank */",
    "bad sql",
    add + "\0",
    " ".repeat(131073),
    add.repeat(201),
    "alter table t " + Array(400).fill("add c int").join(","),
  ])
    await assert.rejects(compare(sql, add));
  await assert.rejects(compare(add.repeat(23), add.repeat(23)), /500/);
  assert.throws(() => decode(Buffer.of(255)), /UTF/);
});
test("exports", async () => {
  const sql = `alter table "<tag>::" add c text default 'sensitive';`;
  const r = await compare(sql, sql);
  assert(!JSON.stringify(r).includes("sensitive"));
  assert(!format(r).includes("<tag>"));
  const safe = redact(r);
  assert(valid(safe));
  assert(!JSON.stringify(safe).includes("tag"));
  assert.equal(
    safe.findings[0].a.relativeFile,
    safe.findings[0].b.relativeFile,
  );
});
test("CLI exit codes and output", () => {
  const dir = mkdtempSync(join(tmpdir(), "mill-")),
    path = join(dir, "q.sql");
  try {
    for (const [sql, code] of [
      ["select 1;", 2],
      ["alter table accounts add x text;", 0],
      ["select 1;alter table accounts add plan text;", 1],
      [Buffer.of(255), 2],
    ]) {
      writeFileSync(path, sql);
      const r = spawnSync(
        process.execPath,
        [
          "cli.js",
          "--a",
          "billing.sql",
          "--b",
          path,
          "--format",
          "json",
          "--redact",
        ],
        { encoding: "utf8" },
      );
      assert.equal(r.status, code);
      if (r.stdout) {
        assert(valid(JSON.parse(r.stdout)));
        assert(!r.stdout.includes("accounts"));
      }
    }
  } finally {
    unlinkSync(path);
    rmdirSync(dir);
  }
});
test("index include columns count once and preserve old names", async () => {
  const r = await compare(
    "create index ix on t(d) include(c);",
    "alter table t rename column c to v;",
  );
  assert.equal(r.findings.length, 1);
  assert.equal(r.findings[0].rule, "M02");
  assert.equal(r.findings[0].target.column, "c");
});
test("conditional disagreement keeps definition details private", async () => {
  const r = await compare(
    "alter table t add if not exists c varchar(12) default 'alpha';",
    "alter table t add c varchar(64) default 'beta';",
  );
  assert.equal(r.counts.review, 1);
  assert.match(r.findings[0].reason, /Different definitions/);
  for (const mode of ["text", "markdown", "json"])
    assert.doesNotMatch(format(r, mode), /alpha|beta/);
});
test("ordered file limits are aggregate", async () => {
  const files = [
    input(add.repeat(110), "a.sql"),
    input(add.repeat(91), "b.sql"),
  ];
  await assert.rejects(analyze(files, [input(add)]), /200 statements/);
  const padded = " ".repeat(67000) + add;
  await assert.rejects(
    analyze([input(padded, "a.sql"), input(padded, "b.sql")], [input(add)]),
    /128 KiB/,
  );
});
test("partial-only and clean reports validate", async () => {
  for (const sql of ["select 1;", "alter table t add d int;"]) {
    const r = await compare(sql, add);
    assert(valid(r));
    assert.equal(r.findings.length, 0);
    assert.equal(r.status, sql.startsWith("select") ? "partial" : "clear");
  }
});
