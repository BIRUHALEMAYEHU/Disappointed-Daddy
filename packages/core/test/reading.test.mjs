import { test } from "node:test";
import assert from "node:assert/strict";
import { GENERATED, MAX_READ_CHARS, readForModel, sliceLines } from "../dist/index.js";

const source = (files) => ({
  name: "demo",
  listFiles: async () => Object.keys(files),
  readFile: async (p) => files[p] ?? null,
  gitSummary: async () => null,
  showCommit: async () => null,
});

test("lockfiles and generated files are refused; real code isn't", async () => {
  for (const p of ["package-lock.json", "web/pnpm-lock.yaml", "go.sum", "dist2/app.min.js", "a.js.map", "x.snap"]) {
    assert.ok(GENERATED.test(p), p);
  }
  for (const p of ["package.json", "src/lock.ts", "src/api.generated.ts", "prisma/schema.prisma", "src/map.ts"]) {
    assert.ok(!GENERATED.test(p), p);
  }
  assert.match(await readForModel(source({ "package-lock.json": "{}" }), "package-lock.json"), /^Refused/);
});

test("short files come back whole and unchanged", async () => {
  assert.equal(await readForModel(source({ "a.ts": "one\ntwo" }), "a.ts"), "one\ntwo");
});

test("long files come back in a capped first part with a note on how to read on", () => {
  const text = Array.from({ length: 3000 }, (_, i) => `line ${i + 1} ${"x".repeat(20)}`).join("\n");
  const out = sliceLines(text);
  assert.ok(out.length < MAX_READ_CHARS + 200);
  assert.match(out, /^\[Lines 1-\d+ of 3000\]/);
  assert.match(out, /call read_file with start_line \d+/);
});

test("line ranges are 1-based, inclusive and clamped", () => {
  const text = "a\nb\nc\nd\ne";
  assert.equal(sliceLines(text, { start: 2, end: 3 }), "[Lines 2-3 of 5]\nb\nc\n\n[2 more lines. To read on, call read_file with start_line 4.]");
  assert.match(sliceLines(text, { start: 4, end: 99 }), /^\[Lines 4-5 of 5\]\nd\ne\n$/);
  assert.match(sliceLines(text, { start: -3, end: 1 }), /^\[Lines 1-1 of 5\]\na\n/);
});
