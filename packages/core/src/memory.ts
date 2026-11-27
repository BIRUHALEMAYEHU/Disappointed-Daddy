import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * What Dad remembers about a developer across all their projects: short habits he noticed, like
 * "Explains what the code does but rarely why". Never code, file names or secrets.
 */
export interface Habit {
  text: string;
  kind: "weakness" | "strength";
  /** How many times Dad has noticed it. */
  seen: number;
  /** Last time it was noticed (YYYY-MM-DD). */
  last: string;
  /** The project it was last noticed in. */
  project?: string;
}

export interface Memory {
  habits: Habit[];
}

export interface MemoryStore {
  load(): Promise<Memory>;
  save(memory: Memory): Promise<void>;
}

export const MAX_HABITS = 15;
export const MAX_HABIT_CHARS = 140;
const today = () => new Date().toISOString().slice(0, 10);

export const emptyMemory = (): Memory => ({ habits: [] });

/** Accepts only well-formed memory, so a hand-edited or old file can never break a session. */
export function normalizeMemory(data: unknown): Memory {
  const raw = data && typeof data === "object" && Array.isArray((data as Memory).habits) ? (data as Memory).habits : [];
  const habits = raw
    .filter((h): h is Habit => Boolean(h) && typeof h.text === "string" && (h.kind === "weakness" || h.kind === "strength"))
    .map((h) => ({
      text: h.text.slice(0, MAX_HABIT_CHARS),
      kind: h.kind,
      seen: typeof h.seen === "number" && h.seen > 0 ? Math.floor(h.seen) : 1,
      last: typeof h.last === "string" ? h.last.slice(0, 10) : today(),
      ...(typeof h.project === "string" ? { project: h.project.slice(0, 120) } : {}),
    }));
  return { habits: habits.slice(0, MAX_HABITS) };
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, "").replace(/\s+/g, " ").trim();

/**
 * Adds a habit, or bumps it if Dad already noted the same thing. When full, the least-seen, oldest habit
 * is forgotten. Returns false if the text is unusable.
 */
export function rememberHabit(memory: Memory, text: string, kind: Habit["kind"], project?: string, on = today()): boolean {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, MAX_HABIT_CHARS);
  if (clean.length < 8) return false;
  const k = key(clean);
  const existing = memory.habits.find((h) => {
    const hk = key(h.text);
    return hk === k || hk.includes(k) || k.includes(hk);
  });
  if (existing) {
    existing.seen += 1;
    existing.last = on;
    existing.kind = kind;
    if (clean.length > existing.text.length) existing.text = clean;
    if (project) existing.project = project;
    return true;
  }
  memory.habits.push({ text: clean, kind, seen: 1, last: on, ...(project ? { project } : {}) });
  if (memory.habits.length > MAX_HABITS) {
    memory.habits.sort((a, b) => b.seen - a.seen || b.last.localeCompare(a.last));
    memory.habits.length = MAX_HABITS;
  }
  return true;
}

export function forgetHabit(memory: Memory, text: string): boolean {
  const before = memory.habits.length;
  memory.habits = memory.habits.filter((h) => h.text !== text);
  return memory.habits.length !== before;
}

/** The memory section of the kickoff message. */
export function summarizeMemory(memory: Memory, otherProjectsWeak: string[] = []): string {
  const habits = [...memory.habits].sort((a, b) => b.seen - a.seen);
  const lines = habits.map((h) => `- [${h.kind}] ${h.text} (noticed ${h.seen}x, last ${h.last}${h.project ? ` in ${h.project}` : ""})`);
  const parts = [`What you remember about this developer from earlier sessions:\n${lines.join("\n") || "- nothing yet"}`];
  if (otherProjectsWeak.length) parts.push(`Weak spots in their other projects: ${otherProjectsWeak.join("; ")}`);
  return parts.join("\n");
}

/** CLI and VS Code: ~/.disappointed-dad/memory.json, shared by all projects on this machine. */
export class FileMemoryStore implements MemoryStore {
  constructor(private readonly file = path.join(os.homedir(), ".disappointed-dad", "memory.json")) {}
  async load(): Promise<Memory> {
    try {
      return normalizeMemory(JSON.parse(fs.readFileSync(this.file, "utf8")));
    } catch {
      return emptyMemory();
    }
  }
  async save(memory: Memory): Promise<void> {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(memory, null, 2) + "\n", { mode: 0o600 });
  }
  get path() {
    return this.file;
  }
}
