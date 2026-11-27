import { test } from "node:test";
import assert from "node:assert/strict";
import { dadSays, interviewHref, overview } from "../lib/dashboard.ts";

const at = new Date("2026-11-20T12:00:00Z");
const rows = [
  {
    repo: "me/api",
    updatedAt: at,
    data: {
      topics: {
        Auth: { status: "solid", notes: "good", lastAsked: "2026-11-19", files: [] },
        Caching: { status: "weak", notes: "no idea about TTLs", lastAsked: "2026-11-18", files: [] },
        Retries: { status: "partial", notes: "half", lastAsked: "2026-11-10", files: [] },
      },
      mocks: [{ date: "2026-11-15", score: 6, weakest: "Caching" }],
    },
  },
  {
    repo: "me/web",
    updatedAt: at,
    data: {
      topics: { State: { status: "weak", notes: "", lastAsked: "2026-11-01" } },
      mocks: [{ date: "2026-11-19", score: 4, weakest: "State" }],
    },
  },
];

test("overview counts grades per repo and overall", () => {
  const o = overview(rows);
  assert.equal(o.graded, 4);
  assert.equal(o.solidShare, 0.25);
  assert.deepEqual(o.repos.map((r) => [r.repo, r.solid, r.partial, r.weak]), [["me/api", 1, 1, 1], ["me/web", 0, 0, 1]]);
});

test("needs work: weak before partial, oldest first, solid excluded (nothing due yet)", () => {
  const o = overview(rows, 8, "2026-11-01");
  assert.deepEqual(o.due, []);
  assert.deepEqual(o.needsWork.map((t) => t.topic), ["State", "Caching", "Retries"]);
});

test("due for review: any grade whose date has come, weak first; moved out of needs work", () => {
  // Caching weak asked 11-18 -> due 11-19; Retries partial 11-10 -> 11-13; Auth solid 11-19 -> 11-26; State weak 11-01 -> 11-02.
  const o = overview(rows, 8, "2026-11-20");
  assert.deepEqual(o.due.map((t) => t.topic), ["State", "Caching", "Retries"]);
  assert.deepEqual(o.needsWork, []);
  assert.deepEqual(overview(rows, 8, "2026-11-26").due.map((t) => t.topic), ["State", "Caching", "Retries", "Auth"]);
});

test("last sit-down is the most recent across repos", () => {
  assert.deepEqual(overview(rows).lastMock, { repo: "me/web", date: "2026-11-19", score: 4 });
});

test("malformed stored data is skipped, never thrown", () => {
  const o = overview([
    { repo: "x/y", updatedAt: at, data: null },
    { repo: "x/z", updatedAt: at, data: { topics: { A: { status: "amazing" }, B: "nope" }, mocks: "no" } },
  ]);
  assert.equal(o.graded, 0);
  assert.equal(o.solidShare, null);
  assert.equal(o.lastMock, null);
});

test("dad has something to say for every state", () => {
  assert.match(dadSays(overview([]), 0), /Pick a repo/);
  assert.match(dadSays(overview(rows), 3), /disappointed/);
});

test("interview links encode repo and topic safely", () => {
  assert.equal(interviewHref("me/api", "topic", "Auth & sessions"), "/interview?repo=me%2Fapi&mode=topic&topic=Auth+%26+sessions");
});
