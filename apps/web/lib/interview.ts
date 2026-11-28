import {
  buildSnapshot, emptyProgress, GitHubSource, normalizeMemory,
  type Memory, type MemoryStore, type Progress, type ProgressStore, type RepoSnapshot,
} from "@disappointed-dad/core";
import { allWebProgress, loadMemory, loadWebProgress, saveMemory, saveWebProgress } from "./db";

/** Dad's cross-project memory of one user, in the database. */
export class DbMemoryStore implements MemoryStore {
  constructor(private readonly userId: number) {}
  async load(): Promise<Memory> {
    return normalizeMemory(await loadMemory(this.userId));
  }
  async save(memory: Memory): Promise<void> {
    await saveMemory(this.userId, normalizeMemory(memory));
  }
}

/** Weak and partial topics from the user's other repos, for Dad to connect the dots. Weak first, at most `limit`. */
export async function otherProjectsWeak(userId: number, currentRepo: string, limit = 6): Promise<string[]> {
  const rows = await allWebProgress(userId);
  const found: { label: string; weak: boolean }[] = [];
  for (const row of rows) {
    if (row.repo === currentRepo) continue;
    const topics = (row.data as { topics?: Record<string, { status?: string }> } | null)?.topics;
    if (!topics || typeof topics !== "object") continue;
    for (const [name, t] of Object.entries(topics)) {
      if (t?.status === "weak" || t?.status === "partial") found.push({ label: `${name.slice(0, 80)} (${t.status}, ${row.repo})`, weak: t.status === "weak" });
    }
  }
  return found.sort((a, b) => Number(b.weak) - Number(a.weak)).slice(0, limit).map((f) => f.label);
}

/** Grades for one user + repo, kept in the database (topic names and notes only, no code). */
export class DbProgressStore implements ProgressStore {
  constructor(private readonly userId: number, private readonly repo: string) {}
  async load(): Promise<Progress> {
    return ((await loadWebProgress(this.userId, this.repo)) as Progress | null) ?? emptyProgress(this.repo);
  }
  async save(progress: Progress): Promise<boolean> {
    progress.updated = new Date().toISOString().slice(0, 10);
    return saveWebProgress(this.userId, this.repo, progress);
  }
}

interface Cached {
  source: GitHubSource;
  snapshot: RepoSnapshot;
  at: number;
}

const TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 50;
const g = globalThis as unknown as { __repoCache?: Map<string, Cached> };
const cache = (g.__repoCache ??= new Map());

/**
 * Loads a repo from GitHub and builds its snapshot, reusing a recent copy on this server instance.
 * Keyed per user, so one user's view of a repo is never served to another.
 * The cache lives in memory only and expires after 10 minutes.
 */
export async function loadRepo(userId: number, owner: string, repo: string, token: string | null, sha?: string | null): Promise<Cached> {
  // With a pinned commit the code can't change, so a cached copy is always the same snapshot.
  const key = `${userId}:${owner}/${repo}@${sha ?? "latest"}`.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;

  const source = await new GitHubSource(owner, repo, token ?? undefined).init(sha ?? undefined);
  const snapshot = await buildSnapshot(source);
  const entry = { source, snapshot, at: Date.now() };

  cache.set(key, entry);
  if (!sha) cache.set(`${userId}:${owner}/${repo}@${source.sha}`.toLowerCase(), entry);
  if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  return entry;
}
