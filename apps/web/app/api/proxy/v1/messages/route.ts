import Anthropic from "@anthropic-ai/sdk";
import { supportsFallbacks, TOOLS } from "@disappointed-dad/core";
import { isPro, userFromBearer } from "@/lib/auth";
import { chargeUsage, incrementUsage } from "@/lib/db";
import { meterSse } from "@/lib/meter";
import { chargesCredit } from "@/lib/plans";
import { costMicroUsd, priceFor } from "@/lib/pricing";
import { appUrl, env, PRO_REQUIRED, proDailyRequests } from "@/lib/env";
import { interviewFromKickoff, isProMode, proModelFor } from "@/lib/routing";
import { apiError } from "@/lib/errors";
import { logError } from "@/lib/errorlog";
import { MAX_BODY_BYTES, problemWith } from "@/lib/validate";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_OUTPUT_TOKENS = 16_000;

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

  const used = await incrementUsage(user.id);
  if (used > proDailyRequests()) {
    return apiError(429, "rate_limit_error", "Daily limit reached. It resets at midnight UTC. Use your own key (dad config set-key) or --local meanwhile.");
  }

  const b = body as { messages: Anthropic.Beta.BetaMessageParam[]; system: Anthropic.Beta.BetaTextBlockParam[]; max_tokens?: number };
  // Pro routing: the CLI sends its chosen mode as a header; the interview type comes from the kickoff message.
  const headerMode = req.headers.get("x-dad-pro-mode");
  const model = proModelFor(isProMode(headerMode) ? headerMode : "auto", interviewFromKickoff(b.messages[0]?.content));
  const metered = chargesCredit(user);
  let maxTokens = Math.min(Number(b.max_tokens) || MAX_OUTPUT_TOKENS, MAX_OUTPUT_TOKENS);
  if (metered) {
    // Don't let one response cost much more than the remaining balance.
    const affordable = Math.floor(user.creditMicroUsd / priceFor(model).output);
    maxTokens = Math.max(1024, Math.min(maxTokens, affordable));
  }
  const client = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY") });
  try {
    // The server picks the model, limits and tools; only the conversation comes from the client.
    const upstream = await client.beta.messages
      .create({
        model,
        max_tokens: maxTokens,
        ...(supportsFallbacks(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
        output_config: { effort: "medium" },
        cache_control: { type: "ephemeral" },
        system: b.system.map(({ type, text }) => ({ type, text })),
        tools: TOOLS,
        messages: b.messages,
        stream: true,
      })
      .asResponse();

    const responseBody =
      metered && upstream.ok && upstream.body
        ? meterSse(upstream.body, async (usage, servedBy) => {
            await chargeUsage({
              userId: user.id,
              costMicroUsd: costMicroUsd(usage, model, servedBy),
              model: servedBy ?? model,
              inputTokens: (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
              outputTokens: usage.output_tokens ?? 0,
            });
          })
        : upstream.body;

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
