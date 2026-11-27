import fs from "node:fs";
import path from "node:path";

export type Status = "solid" | "partial" | "weak";

export interface TopicRecord {
  files: string[];
  status: Status;
  lastAsked: string;
  notes: string;
  /** Spaced repetition: when Dad should ask about this again (YYYY-MM-DD). */
  due?: string;
  /** How many times in a row it was graded solid. */
  streak?: number;
}

export interface MockRecord {
  date: string;
  score: number;
  weakest: string;
}

export interface Progress {
  project: string;
  updated: string;
  topics: Record<string, TopicRecord>;
  mocks: MockRecord[];
}

/** Where grades are kept: a local file (CLI, VS Code) or the database (web). */
export interface ProgressStore {
  load(): Promise<Progress>;
  /** Returns true the first time something is saved (so the UI can mention where). */
  save(progress: Progress): Promise<boolean>;
}

export const STATE_DIR = ".disappointed-dad";
const today = () => new Date().toISOString().slice(0, 10);

export function emptyProgress(project: string): Progress {
  return { project, updated: today(), topics: {}, mocks: [] };
}

function file(root: string) {
  return path.join(root, STATE_DIR, "progress.json");
}

export function loadProgress(root: string): Progress {
  try {
    return JSON.parse(fs.readFileSync(file(root), "utf8")) as Progress;
  } catch {
    return emptyProgress(path.basename(path.resolve(root)));
  }
}

export function saveProgress(root: string, progress: Progress): boolean {
  const dir = path.join(root, STATE_DIR);
  const isNew = !fs.existsSync(dir);
  fs.mkdirSync(dir, { recursive: true });
  progress.updated = today();
  fs.writeFileSync(file(root), JSON.stringify(progress, null, 2) + "\n");
  return isNew;
}

/** The default store: .disappointed-dad/progress.json in the project folder. */
export class FileProgressStore implements ProgressStore {
  constructor(private readonly root: string) {}
  async load() {
    return loadProgress(this.root);
  }
  async save(progress: Progress) {
    return saveProgress(this.root, progress);
  }
}

/** Days until a topic comes back: weak tomorrow, partial in 3 days, solid in 7, then 21, then 60 as the streak grows. */
export function reviewInterval(status: Status, streak: number): number {
  if (status === "weak") return 1;
  if (status === "partial") return 3;
  return [7, 21, 60][Math.min(Math.max(streak, 1), 3) - 1];
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** When a topic is due. Older records without `due` are scheduled from when they were last asked. */
export function dueDate(t: Pick<TopicRecord, "status" | "lastAsked" | "due" | "streak">): string {
  if (t.due) return t.due;
  return addDays(t.lastAsked || today(), reviewInterval(t.status, t.streak ?? 1));
}

export function recordVerdict(progress: Progress, topic: string, status: Status, files: string[], notes: string, on = today()) {
  const prev = progress.topics[topic];
  const streak = status === "solid" ? (prev?.status === "solid" ? (prev.streak ?? 1) + 1 : 1) : 0;
  progress.topics[topic] = { status, files, notes, lastAsked: on, streak, due: addDays(on, reviewInterval(status, streak)) };
}

/** Topics whose review date has arrived: weak first, then partial, then solid; most overdue first. */
export function dueTopics(progress: Progress, on = today()): string[] {
  const rank: Record<Status, number> = { weak: 0, partial: 1, solid: 2 };
  return Object.entries(progress.topics)
    .filter(([, t]) => dueDate(t) <= on)
    .sort(([, a], [, b]) => rank[a.status] - rank[b.status] || dueDate(a).localeCompare(dueDate(b)))
    .map(([name]) => name);
}

export function recordMock(progress: Progress, score: number, weakest: string) {
  progress.mocks.push({ date: today(), score, weakest });
}

/**
 * Topics to re-drill: everything that's due (including solid topics, to check it stuck), then any other
 * weak or partial topics. Weak before partial, oldest first.
 */
export function reviewQueue(progress: Progress, on = today()): string[] {
  const rank: Record<Status, number> = { weak: 0, partial: 1, solid: 2 };
  const due = dueTopics(progress, on);
  const rest = Object.entries(progress.topics)
    .filter(([name, t]) => t.status !== "solid" && !due.includes(name))
    .sort(([, a], [, b]) => rank[a.status] - rank[b.status] || a.lastAsked.localeCompare(b.lastAsked))
    .map(([name]) => name);
  return [...due, ...rest];
}

export function summarizeProgress(progress: Progress): string {
  const rows = Object.entries(progress.topics).map(
    ([name, t]) => `- ${name} [${t.status}] (asked ${t.lastAsked}, review due ${dueDate(t)}) ${t.files.join(", ")}: ${t.notes}`,
  );
  const due = dueTopics(progress);
  const mocks = progress.mocks.slice(-5).map((m) => `- ${m.date}: ${m.score}/10, weakest: ${m.weakest}`);
  if (!rows.length && !mocks.length) return "No previous sessions.";
  return [
    `Topics:\n${rows.join("\n") || "- none"}`,
    `Due for review today (spaced repetition): ${due.length ? due.join("; ") : "none"}`,
    `Recent mock scores:\n${mocks.join("\n") || "- none"}`,
  ].join("\n");
}
