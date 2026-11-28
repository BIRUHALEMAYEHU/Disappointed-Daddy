/** Validation for feedback ratings. Pure, so it's easy to test. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODES = new Set(["talk", "again", "sitdown", "topic", "job"]);
const TIERS = new Set(["free", "key", "pro"]);

export interface ParsedFeedback {
  sessionId: string;
  kind: "question" | "session";
  rating: number;
  turn: number;
  mode: string | null;
  tier: string | null;
  comment: string | null;
}

export function parseFeedback(body: unknown): ParsedFeedback | string {
  if (!body || typeof body !== "object") return "Invalid feedback.";
  const b = body as Record<string, unknown>;
  if (typeof b.sessionId !== "string" || !UUID.test(b.sessionId)) return "Invalid session.";
  if (b.kind !== "question" && b.kind !== "session") return "Invalid kind.";
  const rating = b.rating;
  if (typeof rating !== "number" || !Number.isInteger(rating)) return "Invalid rating.";
  if (b.kind === "question" && rating !== 1 && rating !== -1) return "Invalid rating.";
  if (b.kind === "session" && (rating < 1 || rating > 5)) return "Invalid rating.";
  let turn = -1;
  if (b.kind === "question") {
    if (typeof b.turn !== "number" || !Number.isInteger(b.turn) || b.turn < 0 || b.turn > 500) return "Invalid turn.";
    turn = b.turn;
  }
  const comment = typeof b.comment === "string" && b.comment.trim() ? b.comment.trim().slice(0, 1000) : null;
  return {
    sessionId: b.sessionId.toLowerCase(),
    kind: b.kind,
    rating,
    turn,
    mode: typeof b.mode === "string" && MODES.has(b.mode) ? b.mode : null,
    tier: typeof b.tier === "string" && TIERS.has(b.tier) ? b.tier : null,
    comment,
  };
}
