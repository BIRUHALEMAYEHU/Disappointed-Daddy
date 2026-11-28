import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFeedback } from "../lib/feedback.ts";

const id = "123e4567-e89b-42d3-a456-426614174000";

test("question ratings are +1 or -1 with a turn", () => {
  assert.deepEqual(parseFeedback({ sessionId: id, kind: "question", rating: -1, turn: 3, mode: "talk", tier: "free" }), {
    sessionId: id, kind: "question", rating: -1, turn: 3, mode: "talk", tier: "free", comment: null,
  });
  assert.equal(typeof parseFeedback({ sessionId: id, kind: "question", rating: 4, turn: 3 }), "string");
  assert.equal(typeof parseFeedback({ sessionId: id, kind: "question", rating: 1 }), "string");
});

test("session ratings are 1-5 and keep a trimmed, capped comment", () => {
  const f = parseFeedback({ sessionId: id, kind: "session", rating: 5, turn: 99, comment: `  ${"x".repeat(2000)} ` });
  assert.equal(f.turn, -1);
  assert.equal(f.comment.length, 1000);
  assert.equal(typeof parseFeedback({ sessionId: id, kind: "session", rating: 0 }), "string");
  assert.equal(typeof parseFeedback({ sessionId: id, kind: "session", rating: 2.5 }), "string");
});

test("junk is rejected or dropped", () => {
  assert.equal(typeof parseFeedback(null), "string");
  assert.equal(typeof parseFeedback({ sessionId: "nope", kind: "session", rating: 3 }), "string");
  const f = parseFeedback({ sessionId: id, kind: "session", rating: 3, mode: "drop table", tier: "vip" });
  assert.equal(f.mode, null);
  assert.equal(f.tier, null);
});
