/** Who can open /admin: numeric GitHub IDs in ADMIN_GITHUB_IDS (comma separated). Empty = nobody. */
export function adminIds(raw = process.env.ADMIN_GITHUB_IDS ?? ""): Set<string> {
  return new Set(raw.split(",").map((s) => s.trim()).filter((s) => /^\d+$/.test(s)));
}

export const isAdmin = (user: { githubId: string } | null, raw?: string) => Boolean(user && adminIds(raw).has(user.githubId));
