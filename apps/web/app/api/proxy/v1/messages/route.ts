import Anthropic from "@anthropic-ai/sdk";
import { after } from "next/server";
import { supportsFallbacks, TOOLS } from "@disappointed-dad/core";
import { isPro, userFromBearer } from "@/lib/auth";
import { chargeUsage, incrementProxyUsage } from "@/lib/db";
import { meterSse } from "@/lib/meter";
import { chargesCredit } from "@/lib/plans";
import { affordableOutputTokens, costMicroUsd, promptTokens } from "@/lib/pricing";
import { appUrl, env, PRO_REQUIRED, proDailyRequests } from "@/lib/env";
import { interviewFromKickoff, isProMode, proModelFor } from "@/lib/routing";
import { apiError } from "@/lib/errors";
import { logError } from "@/lib/errorlog";
import { snapshotCacheTtl, thinkingMismatch } from "@/lib/limits";
import { isNewTurn, MAX_BODY_BYTES, problemWith, withoutClientCacheMarkers } from "@/lib/validate";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_OUTPUT_TOKENS = 16_000;
/** A turn may make up to 15 model calls (tool steps); the raw-call cap allows that for every turn of the day. */
const CALLS_PER_TURN = 15;

/**
 * Dad Pro: hosted model for paying accounts. Speaks the Messages API so the CLI's normal SDK works against it.
 * Privacy: request and response bodies are streamed through and never logged or stored.
 */
export async function POST(req: Request) {
  const user = await userFromBearer(req);
  if (!user) return apiError(401, "authentication_error", "Not signed in. Run: dad login");
  if (!isPro(user)) {
    return apiError(402, "payment_required", user.creditMicroUsd > 0 || user.proUntil
      ? `You're out of Dad Pro credit. Top up at ${appUrl()}/pro, or use your own key (dad config set-key).`
      : PRO_REQUIRED);
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return apiError(413, "request_too_large", "This session got too long. Start a new one.");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return apiError(400, "invalid_request_error", "Body must be JSON.");
  }
  const problem = problemWith(body);
  if (problem) return apiError(400, "invalid_request_error", problem);

  // Daily limits: turns like the web (tool steps inside a turn are free), plus a generous cap on raw calls.
  const used = await incrementProxyUsage(user.id, isNewTurn((body as { messages: Array<{ role?: unknown; content?: unknown }> }).messages));
  if (used.turns > proDailyRequests() || used.calls > proDailyRequests() * CALLS_PER_TURN) {
    return apiError(429, "rate_limit_error", "Daily limit reached. It resets at midnight UTC. Use your own key (dad config set-key) or --local meanwhile.");
  }

  const b = body as { messages: Anthropic.Beta.BetaMessageParam[]; system: Anthropic.Beta.BetaTextBlockParam[]; max_tokens?: number };
  // Pro routing: the CLI sends its chosen mode as a header; the interview type comes from the kickoff message.
  const headerMode = req.headers.get("x-dad-pro-mode");
  const model = proModelFor(isProMode(headerMode) ? headerMode : "auto", interviewFromKickoff(b.messages[0]?.content));
  const metered = chargesCredit(user);
  const requested = Number(b.max_tokens);
  let maxTokens = requested > 0 ? Math.min(Math.floor(requested), MAX_OUTPUT_TOKENS) : MAX_OUTPUT_TOKENS;
  // Don't let one response cost much more than the remaining balance (input included).
  if (metered) maxTokens = affordableOutputTokens(user.creditMicroUsd, model, raw.length, maxTokens);

  const mismatch = thinkingMismatch();
  const ttl = snapshotCacheTtl();
  const betas: Anthropic.Beta.AnthropicBeta[] = [];
  if (supportsFallbacks(model)) betas.push("server-side-fallback-2026-07-01");
  if (mismatch) betas.push("thinking-binding-controls-2026-08-01");

  const client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY") });
  try {
    // The server picks the model, limits, caching and tools; only the conversation comes from the client.
    const upstream = await client.beta.messages
      .create({
        model,
        max_tokens: maxTokens,
        ...(betas.length ? { betas } : {}),
        ...(supportsFallbacks(model) ? { fallbacks: "default" as const } : {}),
        ...(mismatch ? { thinking: { type: "adaptive" as const, block_binding: { prefix_mismatch_behavior: mismatch } } } : {}),
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
        // The snapshot gets a longer-lived cache entry, so a long pause before answering doesn't re-send the repo at full price.
        system: b.system.map(({ type, text }, i) => (i === 1 && ttl ? { type, text, cache_control: { type: "ephemeral" as const, ttl } } : { type, text })),
        tools: TOOLS,
        messages: withoutClientCacheMarkers(b.messages),
        stream: true,
      })
      .asResponse();

    let responseBody: ReadableStream<Uint8Array> | null = upstream.body;
    if (metered && upstream.ok && upstream.body) {
      const metering = meterSse(upstream.body, async (usage, servedBy) => {
        await chargeUsage({
          userId: user.id,
          costMicroUsd: costMicroUsd(usage, model, servedBy, { ttl: ttl ?? "5m" }),
          model: servedBy ?? model,
          inputTokens: promptTokens(usage),
          outputTokens: usage.output_tokens ?? 0,
        });
      }, (err) => logError({ source: "server", route: "metering", message: err instanceof Error ? err.message : String(err), userId: user.id }));
      responseBody = metering.stream;
      // Keep the function alive until the whole response is read and charged, even if the client hangs up.
      after(() => metering.done);
    }

    return new Response(responseBody, {
      status: upstream.status,
      headers: { "content-type": upstream.headers.get("content-type") ?? "text/event-stream", "cache-control": "no-cache" },
    });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return apiError(429, "rate_limit_error", "Dad is busy right now. Try again in a minute.");
    if (err instanceof Anthropic.BadRequestError) return apiError(400, "invalid_request_error", err.message);
    if (err instanceof Anthropic.APIError) {
      await logError({ source: "server", route: "/api/proxy", message: `APIError ${err.status}: ${err.message}`, userId: user.id });
      return apiError(502, "api_error", "Upstream model error. Try again.");
    }
    throw err;
  }
}
