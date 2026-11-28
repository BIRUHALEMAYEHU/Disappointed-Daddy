import { buildSystemPrompt, TOOLS } from "@disappointed-dad/core";

export const MAX_BODY_BYTES = 1_500_000;
const MAX_MESSAGES = 300;
// Every prompt version a published CLI may send (v1 = CLI 0.1.0-0.1.2, before memory and remember_habit).
const GENUINE_PROMPTS = new Set(
  (["dad", "daddy"] as const).flatMap((voice) => ([1, 2, 3] as const).map((version) => buildSystemPrompt(voice, version))),
);
const TOOL_SETS = new Set([
  TOOLS.map((t) => t.name).sort().join(","),
  TOOLS.map((t) => t.name).filter((n) => n !== "remember_habit").sort().join(","),
]);

/**
 * Checks that a request really is a Disappointed Dad interview, so Pro can't be used
 * as a general-purpose Claude proxy. Returns a problem description, or null if it's fine.
 */
export function problemWith(body: unknown): string | null {
  if (!body || typeof body !== "object") return "Body must be a JSON object.";
  const b = body as Record<string, unknown>;
  if (!Array.isArray(b.messages) || b.messages.length === 0 || b.messages.length > MAX_MESSAGES) return "Invalid messages.";
  if (!Array.isArray(b.system) || b.system.length !== 2) return "Not a Disappointed Dad session.";
  const [prompt, snapshot] = b.system as Array<{ type?: unknown; text?: unknown }>;
  if (prompt?.type !== "text" || typeof prompt.text !== "string" || !GENUINE_PROMPTS.has(prompt.text)) {
    return "Not a Disappointed Dad session (update the CLI: npm i -g disappointed-dad).";
  }
  if (snapshot?.type !== "text" || typeof snapshot.text !== "string" || !snapshot.text.startsWith("# Project snapshot:")) {
    return "Not a Disappointed Dad session.";
  }
  const names = Array.isArray(b.tools) ? (b.tools as Array<{ name?: unknown }>).map((t) => String(t?.name)).sort().join(",") : "";
  if (!TOOL_SETS.has(names)) return "Not a Disappointed Dad session.";
  return null;
}
