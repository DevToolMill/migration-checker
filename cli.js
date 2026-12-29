import {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} from "node:worker_threads";
import { openSync, readSync, closeSync, fstatSync } from "node:fs";
import { basename } from "node:path";
import { format, redact } from "./format.js";
const help =
  "node cli.js a.sql b.sql | node cli.js --a one.sql two.sql --b three.sql [--format json|markdown|text] [--redact]";
if (isMainThread) {
  const args = process.argv.slice(2);
  if (args.includes("--help")) console.log(help);
  else if (args.includes("--version")) console.log("1.0.0");
  else {
    const thread = new Worker(new URL(import.meta.url), { workerData: args });
    const timer = setTimeout(() => {
      console.error("Timed out. Reduce input.");
      process.exit(2);
    }, 12000);
    thread
      .on("message", ({ error, result, code }) => {
        clearTimeout(timer);
        if (error) console.error(error);
        else console.log(result);
        process.exitCode = code;
      })
      .on("error", () => {
        clearTimeout(timer);
        console.error("Analysis failed.");
        process.exitCode = 2;
      });
  }
} else {
  try {
    const { check, decode, max, analyze } = await import("./engine.js");
    let mode = "text",
      hide = false,
      side;
    const lists = { a: [], b: [], pos: [] };
    while (workerData.length) {
      const arg = workerData.shift();
      if (arg === "--format") mode = workerData.shift();
      else if (arg === "--redact") hide = true;
      else if (arg === "--a" || arg === "--b") side = arg.slice(2);
      else {
        check(!arg.startsWith("-"), help);
        lists[side || "pos"].push(arg);
      }
    }
    check(["text", "json", "markdown"].includes(mode), help);
    if (!side) {
      check(lists.pos.length === 2, help);
      lists.a.push(lists.pos.shift());
      lists.b.push(lists.pos.shift());
    }
    check(!lists.pos.length && lists.a.length && lists.b.length, help);
    function read(paths) {
      check(paths.length <= 200, "Limit each side to 200 files.");
      let remaining = max;
      return paths.map((path) => {
        const fd = openSync(path, "r");
        try {
          check(fstatSync(fd).isFile(), "Expected regular files.");
          const data = Buffer.alloc(remaining + 1);
          let n = 0,
            m;
          while (
            n < data.length &&
            (m = readSync(fd, data, n, data.length - n)) > 0
          )
            n += m;
          check((remaining -= n) >= 0, "Reduce each branch to 128 KiB.");
          return { name: basename(path), sql: decode(data.subarray(0, n)) };
        } finally {
          closeSync(fd);
        }
      });
    }
    const r = await analyze(read(lists.a), read(lists.b));
    parentPort.postMessage({
      result: format(hide ? redact(r) : r, mode),
      code: r.findings.length ? 1 : r.status === "partial" ? 2 : 0,
    });
  } catch (e) {
    parentPort.postMessage({
      error: e.code ? "Could not read SQL files." : e.message,
      code: 2,
    });
  }
}
