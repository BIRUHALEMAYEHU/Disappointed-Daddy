/** Request settings for Dad Pro calls. Pure, so it's easy to test. */

/** Cache lifetime for the repo snapshot block. CACHE_TTL_SYSTEM = "1h" (default), "5m", or "off". */
export function snapshotCacheTtl(env: Record<string, string | undefined> = process.env): "1h" | "5m" | null {
  const v = (env.CACHE_TTL_SYSTEM ?? "1h").trim().toLowerCase();
  if (v === "off" || v === "none") return null;
  return v === "5m" ? "5m" : "1h";
}

/**
 * What the API should do when a replayed thinking block no longer matches the conversation.
 * THINKING_MISMATCH = "drop_block" (default: degrade instead of failing the turn), "error", or "off" (send nothing).
 */
export function thinkingMismatch(env: Record<string, string | undefined> = process.env): "drop_block" | "error" | null {
  const v = (env.THINKING_MISMATCH ?? "drop_block").trim().toLowerCase();
  if (v === "off" || v === "none") return null;
  return v === "error" ? "error" : "drop_block";
}
