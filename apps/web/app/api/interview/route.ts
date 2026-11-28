import Anthropic from "@anthropic-ai/sdk";
import {
  InterviewSession, isProviderId, STOP, TurnPaused, MAX_JOB_DESCRIPTION, looksLikeApiKey, looksLikeModel, parseGithubRepo, PROVIDERS, ProviderError,
  type History, type Mode, type ProviderId, type Voice,
} from "@disappointed-dad/core";
import { currentUser, githubToken, isPro, isSameOrigin } from "@/lib/auth";
import { chargeUsage, incrementUsage, loadPrefs, saveSessionEvent, type SessionKey } from "@/lib/db";
import { normalizePrefs, prefsToPrompt } from "@/lib/prefs";
import { chargesCredit } from "@/lib/plans";
import { affordableOutputTokens, costMicroUsd, promptTokens } from "@/lib/pricing";

import { byokDailyRequests, env, PRO_REQUIRED, proDailyRequests } from "@/lib/env";
import { DbMemoryStore, DbProgressStore, loadRepo, otherProjectsWeak } from "@/lib/interview";
import { snapshotCacheTtl, thinkingMismatch } from "@/lib/limits";
import { makePin, readPin } from "@/lib/pin";
import { freeModels } from "@/lib/free";
import { isProMode, proModelFor, type ProMode } from "@/lib/routing";
import { freeStatusFor } from "@/lib/free-server";
import { logError } from "@/lib/errorlog";
import { recordFreeUse } from "@/lib/db";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_BODY_BYTES = 1_500_000;
const MAX_HISTORY = 300;
/** Output cap per Dad Pro response (the proxy uses the same). */
const PRO_MAX_OUTPUT = 16_000;
/** How long one request may run model calls before pausing (Vercel stops the function at 300 s). */
const TURN_BUDGET_MS = 230_000;
const MODES: Mode[] = ["talk", "again", "sitdown", "topic", "job"];

interface Body {
  repo: string;
  mode: Mode;
  voice: Voice;
  topic?: string;
  /** Job prep: the pasted job description (only needed on the first turn). */
  jobDescription?: string;
  hard?: boolean;
  endless?: boolean;
  /** Conversation so far, held by the browser. Empty on the first turn. */
  history: History;
  /** The user's message; null starts the session. */
  message: string | null;
  /**
   * The user's own Anthropic key (bring-your-own-key). Held in their browser, sent with each turn,
   * used for that turn only, and never stored, logged or returned.
   */
  apiKey?: string;
  /** Which provider the key is for (default anthropic). Only the fixed presets are allowed. */
  provider?: ProviderId;
  /** Model for OpenAI-compatible providers (defaults to the preset's model when it has one). */
  model?: string;
  /** "free" = the free tier (Google's free Gemini API), when the user has no key and no Pro. */
  tier?: "free";
  /** Dad Pro model routing: auto (default), max or economy. */
  proMode?: ProMode;
  /** Random id the browser picks for this interview, so its verdicts are grouped in the history. */
  sessionId?: string;
  /** The signed commit pin from the first turn's "done" event. */
  pin?: string;
  /** Continue a turn that stopped partway (after an error or a pause), instead of sending a new message. */
  resume?: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseBody(raw: string): Body | string {
  if (raw.length > MAX_BODY_BYTES) return "This session got too long. Start a new one.";
  let b: Partial<Body>;
  try {
    b = JSON.parse(raw);
  } catch {
    return "Invalid request.";
  }
  if (typeof b.repo !== "string" || !parseGithubRepo(b.repo)) return "Enter a GitHub repo like owner/name.";
  if (!MODES.includes(b.mode as Mode)) return "Invalid mode.";
  if (b.voice !== "dad" && b.voice !== "daddy") return "Invalid voice.";
  if (!Array.isArray(b.history) || b.history.length > MAX_HISTORY) return "Invalid history.";
  if (b.message !== null && (typeof b.message !== "string" || !b.message.trim() || b.message.length > 8000)) return "Invalid message.";
  if (b.history.length === 0 && b.message !== null) return "Start the session first.";
  if (b.resume !== undefined && (b.resume !== true || b.message !== null || b.history.length === 0)) return "Nothing to continue.";
  if (b.mode === "topic" && (typeof b.topic !== "string" || !b.topic.trim())) return "Which topic?";
  if (b.jobDescription !== undefined && (typeof b.jobDescription !== "string" || b.jobDescription.length > MAX_JOB_DESCRIPTION)) {
    return `Job descriptions can be up to ${MAX_JOB_DESCRIPTION.toLocaleString("en")} characters.`;
  }
  if (b.mode === "job" && b.message === null && !b.resume && (b.jobDescription?.trim().length ?? 0) < 80) {
    return "Paste the job description (at least a few lines) so Dad knows what you're preparing for.";
  }
  if (b.tier !== undefined && b.tier !== "free") return "Invalid tier.";
  if (b.proMode !== undefined && !isProMode(b.proMode)) return "Invalid Pro mode.";
  if (b.sessionId !== undefined && (typeof b.sessionId !== "string" || !UUID.test(b.sessionId))) return "Invalid session.";
  if (b.provider !== undefined && !isProviderId(b.provider)) return "Unsupported AI provider.";
  if (b.apiKey !== undefined && (typeof b.apiKey !== "string" || !looksLikeApiKey(b.apiKey.trim()))) {
    return "That doesn't look like an API key. Paste it again without spaces.";
  }
  if (b.model !== undefined && (typeof b.model !== "string" || !looksLikeModel(b.model.trim()))) return "That model name doesn't look right.";
  const preset = PROVIDERS[b.provider ?? "anthropic"];
  if (b.apiKey && preset.kind === "openai" && !(b.model?.trim() || preset.defaultModel)) return `Choose a ${preset.label} model.`;
  return b as Body;
}

/**
 * One turn of a web interview, streamed as newline-delimited JSON events:
 *   {type:"text",delta} {type:"tool",kind,detail} {type:"notice",message} {type:"done",history} {type:"error",message}
 * The conversation (which includes code snippets) lives in the browser; the server keeps nothing.
 */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return Response.json({ error: "Forbidden" }, { status: 403 });
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });

  const raw = await req.text();
  const body = parseBody(raw);
  if (typeof body === "string") return Response.json({ error: body }, { status: 400 });
  /** The very first request of an interview (not a resumed one). */
  const first = body.message === null && !body.resume;

  // Who pays for this turn: the user's own key, the free tier (Google's free Gemini API), or Pro (our key).
  const ownKey = body.apiKey?.trim();
  const free = !ownKey && body.tier === "free";
  const byokProvider: ProviderId = free ? "gemini" : body.provider ?? "anthropic";
  if (free) {
    // Every rule is checked on every turn: region, account age, accepted terms, daily limits.
    const status = await freeStatusFor(user, req, first);
    if (!status.ok) return Response.json({ error: status.message, freeBlock: status.block }, { status: status.block === "terms_not_accepted" ? 403 : 429 });
    await recordFreeUse(user.id, first);
  } else {
    if (!ownKey && !isPro(user)) return Response.json({ error: PRO_REQUIRED, needKey: true }, { status: 402 });
    const limit = ownKey ? byokDailyRequests() : proDailyRequests();
    if ((await incrementUsage(user.id)) > limit) {
      return Response.json({ error: "Daily limit reached. It resets at midnight UTC." }, { status: 429 });
    }
  }

  const { owner, repo } = parseGithubRepo(body.repo)!;
  const encoder = new TextEncoder();
  // Pro routing: which of our models handles this interview (only used when Pro pays).
  const proModel = proModelFor(body.proMode ?? "auto", { mode: body.mode, hard: body.hard });
  // Prepaid Pro: charge every model call at real cost; stop as soon as the balance runs out.
  const metered = !ownKey && !free && chargesCredit(user);
  let balance = user.creditMicroUsd;

  // Session history: only Dad's verdicts and the mock score are kept. A failure here never stops the interview.
  const sessionKey: SessionKey | null = body.sessionId
    ? {
        id: body.sessionId.toLowerCase(), userId: user.id, repo: `${owner}/${repo}`.toLowerCase(), mode: body.mode,
        hard: Boolean(body.hard), tier: free ? "free" : ownKey ? `key:${byokProvider}` : `pro:${body.proMode ?? "auto"}`,
      }
    : null;
  const history = (e: Parameters<typeof saveSessionEvent>[1]) =>
    sessionKey ? saveSessionEvent(sessionKey, e).catch(() => undefined) : Promise.resolve();

  // Closing the tab cancels the model call, so nobody pays for an answer no one will read.
  const abort = new AbortController();
  let clientGone = false;
  const stream = new ReadableStream<Uint8Array>({
    cancel() {
      clientGone = true;
      abort.abort();
    },
    async start(controller) {
      const emit = (event: object) => {
        if (clientGone) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {
          clientGone = true;
        }
      };
      let session: InterviewSession | null = null;
      let pinnedSha: string | null = null;
      try {
        // Later turns read the same commit as the first one (see lib/pin.ts).
        const pinned = first ? null : readPin(body.pin, user.id, `${owner}/${repo}`);
        const { source, snapshot } = await loadRepo(user.id, owner, repo, await githubToken(), pinned);
        if (source.tokenRejected && first) {
          emit({ type: "notice", message: "Your GitHub sign-in has expired, so Dad is reading this public repo without it. Sign out and back in on the home page to refresh it." });
        }
        pinnedSha = source.sha;
        session = await InterviewSession.create({
          source,
          snapshot,
          progressStore: new DbProgressStore(user.id, `${owner}/${repo}`.toLowerCase()),
          memoryStore: new DbMemoryStore(user.id),
          // Only needed to write the kickoff, so only looked up on the first turn.
          // Both only feed the kickoff, so they're only looked up (together) on the first turn.
          ...(first
            ? await Promise.all([
                otherProjectsWeak(user.id, `${owner}/${repo}`.toLowerCase()).catch(() => []),
                loadPrefs(user.id).catch(() => null),
              ]).then(([weak, prefs]) => ({ otherProjectsWeak: weak, preferences: prefsToPrompt(normalizePrefs(prefs)) || undefined }))
            : {}),
          history: body.history,
          mode: body.mode,
          voice: body.voice,
          topic: body.topic,
          jobDescription: body.jobDescription?.trim(),
          hard: body.hard,
          endless: body.endless,
          // Free: Gemini free API. Own key: the provider the user chose. Otherwise Pro on our Anthropic key.
          ...(free
            ? { provider: "openai-compatible" as const, providerId: "gemini" as const, apiKey: env("GEMINI_API_KEY"), model: freeModels()[0], fallbackModels: freeModels().slice(1) }
            : ownKey && byokProvider !== "anthropic"
              ? { provider: "openai-compatible" as const, providerId: byokProvider, apiKey: ownKey, model: body.model?.trim() || undefined }
              : { provider: "anthropic" as const, apiKey: ownKey ?? env("ANTHROPIC_API_KEY"), model: ownKey ? body.model?.trim() || undefined : proModel }),
          signal: abort.signal,
          // Pause well before Vercel's 300-second limit so a long turn can be continued instead of killed.
          deadline: Date.now() + TURN_BUDGET_MS,
          thinkingMismatch: thinkingMismatch(),
          snapshotCacheTtl: snapshotCacheTtl(),
          // Pro: each response is capped (and, for prepaid credit, capped by what the balance can pay for).
          ...(!ownKey && !free
            ? { maxTokens: () => (metered ? affordableOutputTokens(balance, proModel, raw.length, PRO_MAX_OUTPUT) : PRO_MAX_OUTPUT) }
            : {}),
        });
        const handlers = {
          onText: (delta: string) => emit({ type: "text", delta }),
          onToolUse: (kind: string, detail: string) => emit({ type: "tool", kind, detail }),
          onNotice: (message: string) => emit({ type: "notice", message }),
          onVerdict: (verdict: { topic: string; status: "solid" | "partial" | "weak"; notes: string }) => history({ verdict }),
          onMockScore: (mockScore: number) => history({ mockScore }),
          onUsage: metered
            ? async (usage: Parameters<typeof costMicroUsd>[0], model: string) => {
                balance = await chargeUsage({
                  userId: user.id,
                  costMicroUsd: costMicroUsd(usage, proModel, model || proModel),
                  model: model || proModel,
                  inputTokens: promptTokens(usage),
                  outputTokens: usage.output_tokens ?? 0,
                });
                emit({ type: "credit", balanceMicroUsd: balance });
                // Out of credit: keep the answer just paid for, then stop before the next model call.
                return balance <= 0 ? STOP : undefined;
              }
            : undefined,
          onStopped: () => emit({ type: "notice", message: "You're out of Dad Pro credit, so Dad stopped here. Top up at /pro to continue, or add your own API key." }),
        };
        if (body.resume) await session.resume(handlers);
        else if (body.message === null) await session.start(handlers);
        else await session.send(body.message, handlers);
        await history({ turn: true });
        emit({ type: "done", history: session.history, pin: makePin(user.id, `${owner}/${repo}`, source.sha) });
      } catch (err) {
        if (abort.signal.aborted) return; // the tab closed: nobody to tell, nothing went wrong
        // Never include the raw error: an SDK error could echo request details.
        const message =
          err instanceof ProviderError
            ? err.status === 401 || err.status === 403 ? `${PROVIDERS[byokProvider].label} rejected that API key.`
            : err.status === 404 ? "That model wasn't found for this provider. Check the model name."
            : err.status === 429
              ? free ? "The free tier is busy right now (it shares one Google quota). Try again in a few minutes, or use your own key."
                : `${PROVIDERS[byokProvider].label} rate limit or quota reached. Try again later.`
            : `${PROVIDERS[byokProvider].label} error: ${err.message.slice(0, 200)}`
          : err instanceof Anthropic.AuthenticationError ? (ownKey ? "Anthropic rejected that API key. Check it at console.anthropic.com." : "The server's API key is invalid.")
          : err instanceof Anthropic.PermissionDeniedError ? "That API key isn't allowed to use this model. Check your Anthropic account."
          : err instanceof Anthropic.RateLimitError ? "Rate limited by Anthropic. Try again in a minute."
          : err instanceof Anthropic.APIError && err.status === 400 && /credit|billing/i.test(err.message) ? "Your Anthropic account is out of credit."
          : err instanceof Anthropic.APIError ? "The AI had a problem. Try again."
          : err instanceof Error && !(err instanceof Anthropic.AnthropicError) ? err.message
          : "Something went wrong.";
        // Log problems on our side (not bad keys, limits or out-of-credit) for the admin page. No conversation content.
        const ours =
          !(err instanceof TurnPaused) &&
          !(err instanceof ProviderError && [401, 403, 404, 429].includes(err.status)) &&
          !(err instanceof Anthropic.AuthenticationError && ownKey) &&
          !(err instanceof Anthropic.RateLimitError) &&
          !(err instanceof Anthropic.PermissionDeniedError);
        if (ours) {
          const detail = err instanceof Error ? `${err.constructor.name}: ${err.message}` : String(err);
          await logError({ source: "server", route: `/api/interview (${free ? "free" : ownKey ? byokProvider : "pro"})`, message: detail, userId: user.id });
        }
        // If the turn stopped partway with a valid history, hand it back so the browser can continue it without
        // paying again for what was already done.
        const canContinue = session?.canResume && pinnedSha !== null;
        emit({
          type: "error",
          message,
          ...(canContinue ? { resumable: true, history: session!.history, pin: makePin(user.id, `${owner}/${repo}`, pinnedSha!) } : {}),
        });
      } finally {
        if (!clientGone) {
          try {
            controller.close();
          } catch {
            /* already closed */
          }
        }
      }
    },
  });

  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-cache" } });
}
