import { currentUser, githubToken } from "@/lib/auth";

export const runtime = "nodejs";

export interface RepoItem {
  fullName: string;
  description: string | null;
  language: string | null;
  stars: number;
  fork: boolean;
  pushedAt: string | null;
}

interface GhRepo {
  full_name: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  fork: boolean;
  archived: boolean;
  private: boolean;
  pushed_at: string | null;
}

const TTL_MS = 5 * 60 * 1000;
const g = globalThis as unknown as { __repoLists?: Map<number, { at: number; repos: RepoItem[] }> };
const cache = (g.__repoLists ??= new Map());

async function fetchRepos(url: string, token: string | null): Promise<GhRepo[] | null> {
  const res = await fetch(url, {
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "disappointed-dad",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    cache: "no-store",
  }).catch(() => null);
  if (!res?.ok) return null;
  const data = (await res.json().catch(() => null)) as unknown;
  return Array.isArray(data) ? (data as GhRepo[]) : null;
}

/**
 * The signed-in user's public repositories (their own, plus ones they collaborate on or that belong to
 * their organizations), most recently pushed first. Private repositories are never listed: sign-in only
 * has the read:user permission, and we filter on `private` as well to be sure.
 */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });

  const hit = cache.get(user.id);
  if (hit && Date.now() - hit.at < TTL_MS) return Response.json({ repos: hit.repos });

  const token = await githubToken();
  const base = "per_page=100&sort=pushed";
  let list = token
    ? await fetchRepos(`https://api.github.com/user/repos?${base}&affiliation=owner,collaborator,organization_member`, token)
    : null;
  // No token, or GitHub rejected it: fall back to the public list for this login.
  list ??= await fetchRepos(`https://api.github.com/users/${encodeURIComponent(user.login)}/repos?${base}&type=owner`, null);
  if (!list) return Response.json({ error: "Couldn't load your repositories from GitHub. Type one in instead." }, { status: 502 });

  const repos: RepoItem[] = list
    .filter((r) => !r.private && !r.archived && typeof r.full_name === "string")
    .map((r) => ({
      fullName: r.full_name,
      description: r.description?.slice(0, 200) ?? null,
      language: r.language,
      stars: r.stargazers_count ?? 0,
      fork: Boolean(r.fork),
      pushedAt: r.pushed_at,
    }));
  if (cache.size > 500) cache.clear();
  cache.set(user.id, { at: Date.now(), repos });
  return Response.json({ repos });
}
