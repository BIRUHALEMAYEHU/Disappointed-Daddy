/** Request settings for Dad Pro calls. Pure, so it's easy to test. */

/**
 * What the API should do when a replayed thinking block no longer matches the conversation.
 * THINKING_MISMATCH = "drop_block" (default: degrade instead of failing the turn), "error", or "off" (send nothing).
 */
export function thinkingMismatch(env: Record<string, string | undefined> = process.env): "drop_block" | "error" | null {
  const v = (env.THINKING_MISMATCH ?? "drop_block").trim().toLowerCase();
  if (v === "off" || v === "none") return null;
  return v === "error" ? "error" : "drop_block";
}
