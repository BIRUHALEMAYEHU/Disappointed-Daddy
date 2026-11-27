/** Pure helpers that turn stored progress into dashboard numbers. No database access here, so it's easy to test. */

export type Status = "solid" | "partial" | "weak";

export interface RepoSummary {
  repo: string;
  updatedAt: Date;
  solid: number;
  partial: number;
  weak: number;
  lastMock: { date: string; score: number } | null;
}

export interface WeakTopic {
  repo: string;
  topic: string;
  status: Exclude<Status, "solid">;
  notes: string;
  lastAsked: string;
}

export interface Overview {
  repos: RepoSummary[];
  needsWork: WeakTopic[];
  graded: number;
  solidShare: number | null;
  lastMock: { repo: string; date: string; score: number } | null;
}

const STATUSES: Status[] = ["solid", "partial", "weak"];
const str = (v: unknown): v is string => typeof v === "string";

/** Reads one stored progress blob defensively: anything malformed is skipped, never thrown. */
function parse(data: unknown) {
  const d = (data && typeof data === "object" ? data : {}) as { topics?: unknown; mocks?: unknown };
  const topics: { topic: string; status: Status; notes: string; lastAsked: string }[] = [];
  if (d.topics && typeof d.topics === "object") {
    for (const [topic, t] of Object.entries(d.topics as Record<string, unknown>)) {
      const r = (t && typeof t === "object" ? t : {}) as { status?: unknown; notes?: unknown; lastAsked?: unknown };
      if (!STATUSES.includes(r.status as Status)) continue;
      topics.push({ topic, status: r.status as Status, notes: str(r.notes) ? r.notes : "", lastAsked: str(r.lastAsked) ? r.lastAsked : "" });
    }
  }
  const mocks = (Array.isArray(d.mocks) ? d.mocks : [])
    .filter((m): m is { date: string; score: number } => Boolean(m) && str(m.date) && typeof m.score === "number");
  return { topics, mocks };
}

export function overview(rows: { repo: string; data: unknown; updatedAt: Date }[], needsWorkLimit = 8): Overview {
  const repos: RepoSummary[] = [];
  const needsWork: WeakTopic[] = [];
  let lastMock: Overview["lastMock"] = null;
  for (const row of rows) {
    const { topics, mocks } = parse(row.data);
    const count = (s: Status) => topics.filter((t) => t.status === s).length;
    const latest = mocks.length ? mocks[mocks.length - 1] : null;
    repos.push({ repo: row.repo, updatedAt: row.updatedAt, solid: count("solid"), partial: count("partial"), weak: count("weak"), lastMock: latest });
    if (latest && (!lastMock || latest.date > lastMock.date)) lastMock = { repo: row.repo, date: latest.date, score: latest.score };
    for (const t of topics) if (t.status !== "solid") needsWork.push({ repo: row.repo, ...t, status: t.status });
  }
  // Weak before partial; within each, the one Dad asked about longest ago first.
  needsWork.sort((a, b) => (a.status === b.status ? a.lastAsked.localeCompare(b.lastAsked) : a.status === "weak" ? -1 : 1));
  const graded = repos.reduce((n, r) => n + r.solid + r.partial + r.weak, 0);
  const solid = repos.reduce((n, r) => n + r.solid, 0);
  return { repos, needsWork: needsWork.slice(0, needsWorkLimit), graded, solidShare: graded ? solid / graded : null, lastMock };
}

/** Dad's one-liner at the top of the dashboard. */
export function dadSays(o: Overview, interviews: number): string {
  if (interviews === 0 && o.graded === 0) return "You signed up and then just stood there. Pick a repo.";
  if (o.solidShare === null) return "You talked, but you didn't answer anything. Try again.";
  if (o.solidShare >= 0.8) return "Fine. I'm not disappointed. Don't let it go to your head.";
  if (o.solidShare >= 0.5) return "Getting there. Half of this you could explain to a stranger.";
  return "I'm not angry. I'm just disappointed.";
}

/** Shortest unique-ish grade summary, e.g. "2 A  1 C  0 D". */
export const GRADE_LETTER: Record<Status, string> = { solid: "A", partial: "C", weak: "D" };

/** The interview link for drilling a topic, or for re-running a repo in a mode. */
export function interviewHref(repo: string, mode: "talk" | "again" | "topic" | "sitdown", topic?: string) {
  const q = new URLSearchParams({ repo, mode });
  if (topic) q.set("topic", topic);
  return `/interview?${q.toString()}`;
}
