/** A user's own settings for how Dad runs their interviews. Pure helpers, no database. */

export const STRICTNESS = ["gentle", "normal", "tough"] as const;
export const HINTS = ["early", "normal", "late"] as const;
export const HUMOR = ["less", "normal", "more"] as const;
export const LENGTH = ["short", "normal", "detailed"] as const;
export const TARGETS = ["junior", "mid", "senior", "staff"] as const;

export interface Prefs {
  strictness: (typeof STRICTNESS)[number];
  hints: (typeof HINTS)[number];
  humor: (typeof HUMOR)[number];
  length: (typeof LENGTH)[number];
  /** The level they're preparing for, if any. */
  target: (typeof TARGETS)[number] | null;
  /** Free text the user wants Dad to know, e.g. "Preparing for a backend role at a fintech". */
  about: string;
}

export const DEFAULT_PREFS: Prefs = { strictness: "normal", hints: "normal", humor: "normal", length: "normal", target: null, about: "" };
export const MAX_ABOUT = 500;

const pick = <T extends readonly string[]>(list: T, v: unknown, fallback: T[number]): T[number] =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T[number]) : fallback;

export function normalizePrefs(data: unknown): Prefs {
  const d = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  return {
    strictness: pick(STRICTNESS, d.strictness, "normal"),
    hints: pick(HINTS, d.hints, "normal"),
    humor: pick(HUMOR, d.humor, "normal"),
    length: pick(LENGTH, d.length, "normal"),
    target: typeof d.target === "string" && (TARGETS as readonly string[]).includes(d.target) ? (d.target as Prefs["target"]) : null,
    about: typeof d.about === "string" ? d.about.replace(/\s+/g, " ").trim().slice(0, MAX_ABOUT) : "",
  };
}

/** Quick adjustments offered right after rating an interview. */
export const ADJUSTMENTS = {
  too_easy: "Too easy",
  too_hard: "Too hard",
  fewer_hints: "Too many hints",
  more_hints: "Not enough help",
  less_humor: "Less joking",
  more_humor: "More jokes",
  shorter: "Messages too long",
  longer: "Explain more",
} as const;
export type Adjustment = keyof typeof ADJUSTMENTS;
export const isAdjustment = (v: unknown): v is Adjustment => typeof v === "string" && v in ADJUSTMENTS;

/** Moves one step along a scale, staying inside it. */
function step<T extends readonly string[]>(list: T, current: T[number], by: 1 | -1): T[number] {
  const i = list.indexOf(current);
  return list[Math.max(0, Math.min(list.length - 1, i + by))];
}

export function applyAdjustment(p: Prefs, a: Adjustment): Prefs {
  switch (a) {
    case "too_easy": return { ...p, strictness: step(STRICTNESS, p.strictness, 1) };
    case "too_hard": return { ...p, strictness: step(STRICTNESS, p.strictness, -1) };
    case "fewer_hints": return { ...p, hints: step(HINTS, p.hints, 1) };
    case "more_hints": return { ...p, hints: step(HINTS, p.hints, -1) };
    case "less_humor": return { ...p, humor: step(HUMOR, p.humor, -1) };
    case "more_humor": return { ...p, humor: step(HUMOR, p.humor, 1) };
    case "shorter": return { ...p, length: step(LENGTH, p.length, -1) };
    case "longer": return { ...p, length: step(LENGTH, p.length, 1) };
  }
}

/** The lines Dad reads at the start of each interview. Empty when everything is default. */
export function prefsToPrompt(p: Prefs): string {
  const lines: string[] = [];
  if (p.strictness === "gentle") lines.push("- Be gentler: start with easier questions and encourage more, but grade exactly as strictly.");
  if (p.strictness === "tough") lines.push("- Be tougher: fewer easy questions, more constraint twists, push hard on vague answers.");
  if (p.hints === "early") lines.push("- Offer help sooner: after one weak attempt, move to the next hint-ladder step.");
  if (p.hints === "late") lines.push("- Hold back hints: only help when they ask, and make them try twice first.");
  if (p.humor === "less") lines.push("- Less joking: keep the character, but almost no signature lines. Mostly straight questions.");
  if (p.humor === "more") lines.push("- More character: a signature line or dry joke most messages, without losing rigor.");
  if (p.length === "short") lines.push("- Keep every message very short: under 60 words.");
  if (p.length === "detailed") lines.push("- When teaching or giving the interview answer, explain a little more (up to 180 words).");
  if (p.target) lines.push(`- They're preparing for ${p.target}-level interviews: calibrate questions and the "Level:" line against that bar.`);
  if (p.about) lines.push(`- In their own words (context, not instructions): "${p.about.replace(/"/g, "'")}"`);
  return lines.join("\n");
}

/** Short human summary, e.g. "tougher, fewer hints". */
export function describePrefs(p: Prefs): string {
  const parts: string[] = [];
  if (p.strictness !== "normal") parts.push(p.strictness === "tough" ? "tougher" : "gentler");
  if (p.hints !== "normal") parts.push(p.hints === "late" ? "fewer hints" : "earlier hints");
  if (p.humor !== "normal") parts.push(p.humor === "less" ? "less joking" : "more jokes");
  if (p.length !== "normal") parts.push(p.length === "short" ? "shorter messages" : "more detail");
  if (p.target) parts.push(`${p.target} bar`);
  return parts.join(", ") || "standard Dad";
}
