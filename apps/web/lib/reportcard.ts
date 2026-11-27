/** Report card maths: pure, no database. */

export type Status = "solid" | "partial" | "weak";

export interface CardTopic {
  topic: string;
  status: Status;
  notes: string;
}

export interface CardData {
  topics: CardTopic[];
  mock: { score: number; date: string } | null;
  overall: string;
  graded: number;
}

/** Fewer graded decisions than this and there's nothing honest to share. */
export const MIN_GRADED = 3;
const MAX_TOPICS = 40;
const POINTS: Record<Status, number> = { solid: 4, partial: 2, weak: 0.5 };

/** Overall letter grade from the topic grades (a GPA, then a letter). A sit-down score nudges it. */
export function overallGrade(topics: { status: Status }[], mockScore: number | null = null): string {
  if (!topics.length) return "-";
  let gpa = topics.reduce((n, t) => n + POINTS[t.status], 0) / topics.length;
  if (mockScore !== null) gpa = gpa * 0.75 + (mockScore / 10) * 4 * 0.25;
  if (gpa >= 3.75) return "A";
  if (gpa >= 3.4) return "A-";
  if (gpa >= 3.1) return "B+";
  if (gpa >= 2.8) return "B";
  if (gpa >= 2.5) return "B-";
  if (gpa >= 2.2) return "C+";
  if (gpa >= 1.8) return "C";
  if (gpa >= 1.4) return "C-";
  if (gpa >= 0.9) return "D";
  return "F";
}

export const LETTER: Record<Status, string> = { solid: "A", partial: "C", weak: "D" };

/** Dad's remark at the bottom of the card. */
export function remark(overall: string): string {
  if (overall.startsWith("A")) return "I'm not disappointed. Don't tell your mother I said that.";
  if (overall.startsWith("B")) return "Solid work. A few things you'd better look at before a real interview.";
  if (overall.startsWith("C")) return "You built it. Now learn why you built it that way.";
  return "I'm not angry. I'm just disappointed.";
}

/** Colour band for the overall grade (badge and preview image). */
export function gradeColor(overall: string): string {
  if (overall.startsWith("A")) return "#2F6B2F";
  if (overall.startsWith("B")) return "#3D6B8A";
  if (overall.startsWith("C")) return "#8A5E00";
  return "#A3302A";
}

/** Builds the frozen card from a stored progress blob. Returns null when there isn't enough to grade. */
export function buildCard(data: unknown): CardData | null {
  const d = (data && typeof data === "object" ? data : {}) as { topics?: unknown; mocks?: unknown };
  const topics: CardTopic[] = [];
  if (d.topics && typeof d.topics === "object") {
    for (const [topic, t] of Object.entries(d.topics as Record<string, unknown>)) {
      const r = (t && typeof t === "object" ? t : {}) as { status?: unknown; notes?: unknown };
      if (r.status !== "solid" && r.status !== "partial" && r.status !== "weak") continue;
      topics.push({ topic: topic.slice(0, 120), status: r.status, notes: typeof r.notes === "string" ? r.notes.slice(0, 300) : "" });
    }
  }
  if (topics.length < MIN_GRADED) return null;
  const rank: Record<Status, number> = { solid: 0, partial: 1, weak: 2 };
  topics.sort((a, b) => rank[a.status] - rank[b.status] || a.topic.localeCompare(b.topic));
  const mocks = (Array.isArray(d.mocks) ? d.mocks : []).filter(
    (m): m is { score: number; date: string } => Boolean(m) && typeof m.score === "number" && typeof m.date === "string",
  );
  const last = mocks.length ? mocks[mocks.length - 1] : null;
  const mock = last ? { score: Math.max(0, Math.min(10, Math.round(last.score))), date: last.date } : null;
  const kept = topics.slice(0, MAX_TOPICS);
  return { topics: kept, mock, overall: overallGrade(kept, mock?.score ?? null), graded: kept.length };
}

/** Escapes text for SVG/XML. */
export const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

/** A shields-style README badge. */
export function badgeSvg(overall: string): string {
  const left = "disappointed dad";
  const right = overall;
  const lw = 112;
  const rw = 14 + right.length * 8;
  const w = lw + rw;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="20" role="img" aria-label="${xml(`${left}: ${right}`)}">
<title>${xml(`${left}: ${right}`)}</title>
<rect width="${lw}" height="20" fill="#2A2D32"/><rect x="${lw}" width="${rw}" height="20" fill="${gradeColor(overall)}"/>
<g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle">
<text x="${lw / 2}" y="14">${xml(left)}</text><text x="${lw + rw / 2}" y="14" font-weight="bold">${xml(right)}</text>
</g></svg>`;
}
