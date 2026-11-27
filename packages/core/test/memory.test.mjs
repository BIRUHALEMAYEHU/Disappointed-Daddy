import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildKickoff, dueDate, dueTopics, emptyMemory, emptyProgress, forgetHabit, MAX_HABITS, normalizeMemory,
  recordVerdict, rememberHabit, reviewQueue, summarizeMemory,
} from "../dist/index.js";

test("spaced repetition: weak 1 day, partial 3, solid 7 then 21 then 60", () => {
  const p = emptyProgress("x");
  recordVerdict(p, "Auth", "weak", [], "", "2026-11-01");
  assert.equal(p.topics.Auth.due, "2026-11-02");
  recordVerdict(p, "Auth", "partial", [], "", "2026-11-02");
  assert.equal(p.topics.Auth.due, "2026-11-05");
  recordVerdict(p, "Auth", "solid", [], "", "2026-11-05");
  assert.equal(p.topics.Auth.due, "2026-11-12");
  recordVerdict(p, "Auth", "solid", [], "", "2026-11-12");
  assert.equal(p.topics.Auth.due, "2026-12-03");
  recordVerdict(p, "Auth", "solid", [], "", "2026-12-03");
  assert.equal(p.topics.Auth.due, "2027-02-01");
  recordVerdict(p, "Auth", "weak", [], "", "2027-02-01");
  assert.equal(p.topics.Auth.streak, 0, "a slip resets the streak");
});

test("old records without a due date are scheduled from lastAsked", () => {
  assert.equal(dueDate({ status: "partial", lastAsked: "2026-11-01" }), "2026-11-04");
  assert.equal(dueDate({ status: "solid", lastAsked: "2026-11-01" }), "2026-11-08");
});

test("due topics come first in the review queue, including solid ones", () => {
  const p = emptyProgress("x");
  recordVerdict(p, "Solid old", "solid", [], "", "2026-11-01"); // due 11-08
  recordVerdict(p, "Partial new", "partial", [], "", "2026-11-09"); // due 11-12
  recordVerdict(p, "Weak old", "weak", [], "", "2026-11-05"); // due 11-06
  assert.deepEqual(dueTopics(p, "2026-11-10"), ["Weak old", "Solid old"]);
  assert.deepEqual(reviewQueue(p, "2026-11-10"), ["Weak old", "Solid old", "Partial new"]);
});

test("memory: adds, merges near-duplicates, caps the list", () => {
  const m = emptyMemory();
  assert.ok(rememberHabit(m, "Explains what the code does but rarely why", "weakness", "a/b", "2026-11-01"));
  assert.ok(rememberHabit(m, "explains what the code does but rarely why!", "weakness", "c/d", "2026-11-02"));
  assert.equal(m.habits.length, 1);
  assert.equal(m.habits[0].seen, 2);
  assert.equal(m.habits[0].project, "c/d");
  assert.equal(rememberHabit(m, "ok", "strength"), false, "too short");
  for (let i = 0; i < MAX_HABITS + 5; i++) rememberHabit(m, `Distinct habit number ${i} here`, "strength");
  assert.equal(m.habits.length, MAX_HABITS);
  assert.ok(m.habits.some((h) => h.seen === 2), "the most-seen habit survives");
  assert.ok(forgetHabit(m, m.habits[0].text));
});

test("memory: malformed data is cleaned, never thrown", () => {
  const m = normalizeMemory({ habits: [{ text: "x".repeat(500), kind: "weakness" }, { text: 1 }, null, { text: "ok habit", kind: "boss" }] });
  assert.equal(m.habits.length, 1);
  assert.equal(m.habits[0].text.length, 140);
  assert.deepEqual(normalizeMemory("nope"), { habits: [] });
});

test("kickoff includes memory, and the mode line routing relies on is unchanged", () => {
  const m = emptyMemory();
  rememberHabit(m, "Hand-waves error handling", "weakness", "a/b");
  const memorySummary = summarizeMemory(m, ["Caching (weak, me/api)"]);
  const k = buildKickoff({ mode: "sitdown", hard: true, progressSummary: "none", reviewTopics: [], memorySummary });
  assert.match(k, /Hand-waves error handling/);
  assert.match(k, /Caching \(weak, me\/api\)/);
  assert.match(k, /strict mock interview/);
  assert.match(k, /Difficulty: HARD/);
});
