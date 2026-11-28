/**
 * What hosted AI usage costs us, so prepaid credit can be charged at real cost.
 * Prices are USD per million tokens, Anthropic first-party rates (from the claude-api reference, Nov 2026).
 * Cache writes cost 1.25x input with the 5-minute TTL and 2x with the 1-hour TTL. Update this table when prices change.
 */
interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
}

const PRICES: Record<string, ModelPrice> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
};

/**
 * Haiku 5.5 costs 5x more ($0.50 / $2.50) for prompts over 100K tokens. The reference doesn't say how cache reads
 * scale in that tier, so they're scaled the same way: charging slightly too much beats charging too little.
 */
const LONG_CONTEXT: Record<string, { threshold: number; price: ModelPrice }> = {
  "claude-haiku-5-5": { threshold: 100_000, price: { input: 0.5, output: 2.5, cacheRead: 0.05 } },
};

const WRITE_5M = 1.25;
const WRITE_1H = 2;

/** Unknown models are charged at the most expensive known rate, so we never undercharge. */
const FALLBACK_PRICE: ModelPrice = Object.values(PRICES).reduce((a, b) => (b.output > a.output ? b : a));

function baseName(model: string): string | undefined {
  if (PRICES[model]) return model;
  // Dated or suffixed IDs ("claude-opus-5-5-xyz", "anthropic.claude-opus-5-5"): match the known base name.
  return Object.keys(PRICES).find((k) => model.includes(k));
}

export function priceFor(model: string | undefined | null): ModelPrice {
  const base = model ? baseName(model) : undefined;
  return base ? PRICES[base] : FALLBACK_PRICE;
}

export interface Usage {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  /** Cache writes split by TTL. Streaming responses carry it in `message_start`. */
  cache_creation?: { ephemeral_5m_input_tokens?: number | null; ephemeral_1h_input_tokens?: number | null } | null;
  /**
   * One entry per billed attempt (e.g. a model that declined, then the fallback that answered). When present it is
   * the source of truth for billing; the top-level numbers only cover the attempt that produced the message.
   */
  iterations?: Array<Usage & { type?: string; model?: string | null }> | null;
}

const n = (x: number | null | undefined) => (typeof x === "number" && x > 0 ? x : 0);

/** Cost of one attempt in micro-dollars (unrounded). `ttl` is the TTL the request asked for, used when the split is missing. */
function costOne(u: Usage, model: string | null | undefined, ttl: "5m" | "1h"): number {
  const base = model ? baseName(model) : undefined;
  let p = base ? PRICES[base] : FALLBACK_PRICE;
  const prompt = n(u.input_tokens) + n(u.cache_read_input_tokens) + n(u.cache_creation_input_tokens);
  const long = base ? LONG_CONTEXT[base] : undefined;
  if (long && prompt > long.threshold) p = long.price;

  const written = n(u.cache_creation_input_tokens);
  const w5 = n(u.cache_creation?.ephemeral_5m_input_tokens);
  const w1 = n(u.cache_creation?.ephemeral_1h_input_tokens);
  // Anything written that the split doesn't account for is charged at the requested TTL's rate.
  const rest = Math.max(0, written - w5 - w1);
  const writeCost = w5 * WRITE_5M + w1 * WRITE_1H + rest * (ttl === "1h" ? WRITE_1H : WRITE_5M);

  return n(u.input_tokens) * p.input + writeCost * p.input + n(u.cache_read_input_tokens) * p.cacheRead + n(u.output_tokens) * p.output;
}

/**
 * Cost of one response in micro-dollars (1 USD = 1,000,000), rounded up.
 * `requestedModel` is the model we asked for; `servedModel` is the one in the response. With `usage.iterations`
 * every attempt is charged at its own model's price (an entry with no model ran on the requested one).
 */
export function costMicroUsd(
  usage: Usage,
  requestedModel: string | undefined | null,
  servedModel?: string | null,
  opts: { ttl?: "5m" | "1h" } = {},
): number {
  const ttl = opts.ttl ?? "5m";
  const its = Array.isArray(usage.iterations) ? usage.iterations.filter((it) => it && typeof it === "object") : [];
  const perMillion = its.length
    ? its.reduce((sum, it) => sum + costOne(it, it.model ?? requestedModel, ttl), 0)
    : costOne(usage, servedModel ?? requestedModel, ttl);
  return Math.ceil(perMillion); // tokens x $/MTok = micro-dollars
}

/** Total prompt tokens of a response, for the ledger. */
export function promptTokens(u: Usage): number {
  return n(u.input_tokens) + n(u.cache_read_input_tokens) + n(u.cache_creation_input_tokens);
}

/** Smallest output cap we'll send: below this Dad can't finish a sentence, let alone a question. */
export const MIN_OUTPUT_TOKENS = 1024;

/**
 * The largest output a call may have so it roughly fits the remaining balance, input included.
 * Input is estimated from the request size (~4 characters a token) as if mostly read from cache, plus a fresh
 * write of the newest part of the conversation. Overspend is bounded to one call of at most MIN_OUTPUT_TOKENS.
 */
export function affordableOutputTokens(balanceMicroUsd: number, model: string, requestChars: number, cap: number): number {
  const p = priceFor(model);
  const promptTokens = Math.ceil(Math.max(0, requestChars) / 4);
  const freshTokens = Math.min(promptTokens, 8_000);
  const inputCost = promptTokens * p.cacheRead + freshTokens * p.input * 1.25; // micro-dollars ($/MTok x tokens)
  const left = Math.max(0, balanceMicroUsd - inputCost);
  const affordable = Math.floor(left / p.output);
  return Math.max(MIN_OUTPUT_TOKENS, Math.min(cap, affordable));
}

export const MICRO = 1_000_000;
export const usd = (micro: number) => micro / MICRO;
export const fmtUsd = (micro: number) => `$${(Math.floor(micro / 10_000) / 100).toFixed(2)}`;
