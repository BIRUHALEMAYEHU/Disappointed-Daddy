import { test } from "node:test";
import assert from "node:assert/strict";
import { badgeSvg, buildCard, overallGrade } from "../lib/reportcard.ts";

const t = (status) => ({ status });

test("overall grade from topic grades", () => {
  assert.equal(overallGrade([t("solid"), t("solid"), t("solid")]), "A");
  assert.equal(overallGrade([t("solid"), t("solid"), t("partial")]), "B+");
  assert.equal(overallGrade([t("partial"), t("partial")]), "C");
  assert.equal(overallGrade([t("weak"), t("weak"), t("partial")]), "D");
  assert.equal(overallGrade([t("weak"), t("weak")]), "F");
  assert.equal(overallGrade([]), "-");
});

test("a sit-down score nudges the grade", () => {
  const topics = [t("solid"), t("solid"), t("partial")];
  assert.equal(overallGrade(topics, 10), "A-");
  assert.equal(overallGrade(topics, 2), "B-");
});

test("no card with fewer than 3 graded decisions", () => {
  assert.equal(buildCard({ topics: { A: { status: "solid" }, B: { status: "weak" } } }), null);
  assert.equal(buildCard(null), null);
});

test("card keeps only grades, sorted best first, with clamped mock score", () => {
  const card = buildCard({
    topics: {
      Zed: { status: "weak", notes: "no", files: ["secret/path.ts"] },
      Auth: { status: "solid", notes: "yes" },
      Cache: { status: "partial", notes: "meh" },
      Bogus: { status: "great" },
    },
    mocks: [{ date: "2026-11-01", score: 3 }, { date: "2026-11-20", score: 14 }],
  });
  assert.deepEqual(card.topics.map((x) => x.topic), ["Auth", "Cache", "Zed"]);
  assert.equal(card.graded, 3);
  assert.deepEqual(card.mock, { score: 10, date: "2026-11-20" });
  assert.ok(!JSON.stringify(card).includes("secret/path.ts"), "file paths are not published");
});

test("badge escapes its text", () => {
  const svg = badgeSvg('<script>"&');
  assert.ok(!svg.includes("<script>"));
  assert.ok(svg.includes("&lt;script&gt;&quot;&amp;"));
});
