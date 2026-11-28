import Anthropic from "@anthropic-ai/sdk";
import { buildKickoff, buildSystemPrompt, type Mode } from "./prompts.js";
import {
  FileProgressStore, recordMock, recordVerdict, reviewQueue, summarizeProgress,
  type Progress, type ProgressStore, type Status,
} from "./progress.js";
import { buildSnapshot, commitForModel, FsSource, readForModel, type RepoSnapshot, type RepoSource } from "./scanner.js";
import type { Voice } from "./voices.js";
import { rememberHabit, summarizeMemory, type Memory, type MemoryStore } from "./memory.js";
import { streamChat, toChatMessages, toChatTools } from "./openai.js";
import { PROVIDERS, type ProviderId } from "./providers.js";

export const DEFAULT_MODEL = "claude-opus-5-5";
export const DEFAULT_LOCAL_MODEL = "gpt-oss:20b";
export const DEFAULT_OLLAMA_URL = "http://localhost:11434";

/**
 * "anthropic" = Claude API with the user's key (or, on the web server, the server's key).
 * "ollama"    = a local model; nothing leaves the machine.
 * "hosted"    = Dad Pro on the Disappointed Dad server (it holds the key; snippets pass through it, never stored).
 * "openai-compatible" = the user's own key for an OpenAI-compatible provider (OpenAI, Gemini, OpenRouter…),
 *               chosen with `providerId`.
 */
export type Provider = "anthropic" | "ollama" | "hosted" | "openai-compatible";

export type History = Anthropic.Beta.BetaMessageParam[];

/** Server-side refusal fallbacks exist for Opus/Sonnet/Fable models, not Haiku. */
export const supportsFallbacks = (model: string) => !/haiku/i.test(model);

export interface SessionOptions {
  mode: Mode;
  voice: Voice;
  /** Where the code comes from. Defaults to the folder `root`. */
  source?: RepoSource;
  root?: string;
  /** Where grades are saved. Defaults to `<root>/.disappointed-dad/progress.json`. */
  progressStore?: ProgressStore;
  /** Cross-project memory of the developer's habits. Without one, Dad has no memory beyond this project. */
  memoryStore?: MemoryStore;
  /** Weak topics from the developer's other projects (the web app knows these), e.g. "Caching (me/api)". */
  otherProjectsWeak?: string[];
  /** The developer's own settings for how Dad runs sessions, already written as short lines. */
  preferences?: string;
  /** Resume an earlier conversation (the web app keeps it in the browser between requests). */
  history?: History;
  /** Reuse a snapshot built earlier (the web app caches it). */
  snapshot?: RepoSnapshot;
  provider?: Provider;
  /** Which OpenAI-compatible provider, when provider = "openai-compatible". */
  providerId?: ProviderId;
  /** OpenAI-compatible only: models to try, in order, when `model` is busy (e.g. a free tier's "high demand"). */
  fallbackModels?: string[];
  ollamaUrl?: string;
  serverUrl?: string;
  hostedToken?: string;
  /** Dad Pro model routing (hosted only): "auto" (default), "max" or "economy". */
  proMode?: "auto" | "max" | "economy";
  topic?: string;
  /** Job prep mode: the job posting to prepare for. */
  jobDescription?: string;
  hard?: boolean;
  endless?: boolean;
  model?: string;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  apiKey?: string;
  /**
   * Output cap for each model call, asked for again before every call (the web uses it to cap Dad Pro by the
   * remaining balance). Default 64000.
   */
  maxTokens?: () => number;
  /** Cancels the in-flight model call (e.g. the browser tab closed). */
  signal?: AbortSignal;
  /**
   * What the API does when a replayed thinking block no longer matches the conversation (Anthropic only).
   * "drop_block" (default) degrades gracefully instead of failing the whole turn; null sends nothing.
   */
  thinkingMismatch?: "drop_block" | "error" | null;
  /**
   * Cache lifetime for the repo snapshot block (Anthropic only). "1h" (default) survives long pauses between
   * answers, which otherwise make the next message re-send the whole repo at full price. null = no marker.
   */
  snapshotCacheTtl?: "1h" | "5m" | null;
  /**
   * Time (epoch ms) after which the turn pauses before its next model call instead of continuing, so a host with a
   * hard time limit (Vercel: 300 s) never kills a turn halfway. The turn can then be continued with resume().
   */
  deadline?: number;
}

/** Thrown when a turn pauses at the deadline. The history is valid; call resume() to continue the turn. */
export class TurnPaused extends Error {
  constructor() {
    super("This turn is taking a while. Continue it to pick up where Dad left off.");
    this.name = "TurnPaused";
  }
}

/** Returned by onUsage to stop the turn after this response, e.g. when prepaid credit has run out. */
export const STOP = "stop" as const;

export interface SessionHandlers {
  onText: (delta: string) => void;
  onToolUse?: (name: string, detail: string) => void;
  onNotice?: (message: string) => void;
  onProgressCreated?: (where: string) => void;
  /** Called after every model response with its token usage (used to meter hosted usage). */
  onUsage?: (
    usage: Anthropic.Beta.BetaUsage | Anthropic.Usage,
    model: string,
  ) => void | typeof STOP | Promise<void | typeof STOP>;
  /** Called when a turn is stopped by onUsage returning STOP, after the paid response was kept. */
  onStopped?: () => void;
  /** Called when Dad grades a decision (used for session history). */
  onVerdict?: (verdict: { topic: string; status: Status; notes: string }) => void | Promise<void>;
  /** Called when a sit-down mock interview is scored. */
  onMockScore?: (score: number, weakest: string) => void | Promise<void>;
}

/** The interviewer's tools. Exported so the hosted proxy can verify requests use exactly these. */
export const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "read_file",
    description:
      "Read one file from the user's project (path relative to the project root). Long files come back in parts: use start_line and end_line to read further. Secrets, .env files, lockfiles and ignored folders are refused.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Relative path, e.g. src/routes/auth.ts" },
        start_line: { type: "integer", description: "Optional: first line to read (1-based). Use it for long files." },
        end_line: { type: "integer", description: "Optional: last line to read (inclusive)." },
      },
      required: ["path"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "show_commit",
    description: "Show one git commit: message, changed files and a capped diff.",
    input_schema: {
      type: "object",
      properties: { hash: { type: "string", description: "Short or full commit hash from the history" } },
      required: ["hash"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "record_verdict",
    description: "Save the grade for one design decision to the user's progress. Call once per graded decision.",
    input_schema: {
      type: "object",
      properties: {
        topic: { type: "string", description: "Short stable name, e.g. 'Auth middleware'" },
        status: { type: "string", enum: ["solid", "partial", "weak"] },
        files: { type: "array", items: { type: "string" } },
        notes: { type: "string", description: "One line: what they got right or missed" },
      },
      required: ["topic", "status", "files", "notes"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "remember_habit",
    description:
      "Remember a pattern in how this developer explains their code that would matter in any project, e.g. 'Explains what code does but rarely why' or 'Strong on SQL indexing'. At most two per session. Never include code, file names, secrets or personal details.",
    input_schema: {
      type: "object",
      properties: {
        habit: { type: "string", description: "One short sentence about the person's skill, under 140 characters" },
        kind: { type: "string", enum: ["weakness", "strength"] },
      },
      required: ["habit", "kind"],
      additionalProperties: false,
    },
    strict: true,
  },
  {
    name: "record_mock_score",
    description: "Save the final score of a sit-down mock interview.",
    input_schema: {
      type: "object",
      properties: {
        score: { type: "integer", description: "Total out of 10" },
        weakest: { type: "string", description: "Weakest area" },
      },
      required: ["score", "weakest"],
      additionalProperties: false,
    },
    strict: true,
  },
];

const str = (v: unknown): v is string => typeof v === "string";

export class InterviewSession {
  private readonly local: boolean;
  private readonly system: Anthropic.Beta.BetaTextBlockParam[];
  private readonly kickoff: string;

  private constructor(
    private readonly opts: SessionOptions,
    /** Anthropic SDK client; null for OpenAI-compatible providers. */
    private readonly client: Anthropic | null,
    private readonly source: RepoSource,
    private readonly store: ProgressStore,
    readonly snapshot: RepoSnapshot,
    readonly progress: Progress,
    private readonly messages: History,
    private readonly memory: Memory | null,
  ) {
    this.local = opts.provider === "ollama";
    // Both system blocks stay identical for the whole session so the prompt cache keeps hitting.
    this.system = [
      { type: "text", text: buildSystemPrompt(opts.voice) },
      { type: "text", text: `# Project snapshot: ${snapshot.name}\n\n${snapshot.text}` },
    ];
    this.kickoff = buildKickoff({
      mode: opts.mode,
      topic: opts.topic,
      jobDescription: opts.jobDescription,
      hard: opts.hard,
      endless: opts.endless,
      progressSummary: summarizeProgress(progress),
      reviewTopics: reviewQueue(progress),
      memorySummary: memory ? summarizeMemory(memory, opts.otherProjectsWeak) : undefined,
      preferences: opts.preferences?.slice(0, 1500),
    });
  }

  static async create(opts: SessionOptions): Promise<InterviewSession> {
    const source = opts.source ?? new FsSource(opts.root ?? process.cwd());
    const store = opts.progressStore ?? new FileProgressStore(opts.root ?? process.cwd());
    const local = opts.provider === "ollama";

    let client: Anthropic | null;
    if (opts.provider === "openai-compatible") {
      const preset = opts.providerId ? PROVIDERS[opts.providerId] : undefined;
      if (!preset || preset.kind !== "openai" || !preset.baseUrl) throw new Error("Choose a supported AI provider.");
      if (!opts.apiKey) throw new Error(`Add your ${preset.label} API key first.`);
      if (!(opts.model ?? preset.defaultModel)) throw new Error(`Choose a ${preset.label} model (e.g. from ${preset.keyUrl.split("/").slice(0, 3).join("/")}).`);
      client = null;
    } else if (local) {
      // Ollama serves an Anthropic-compatible Messages API; the token is a placeholder it ignores.
      client = new Anthropic({ baseURL: opts.ollamaUrl ?? DEFAULT_OLLAMA_URL, apiKey: "ollama" });
    } else if (opts.provider === "hosted") {
      if (!opts.serverUrl || !opts.hostedToken) throw new Error("Hosted mode needs you to sign in first: dad login");
      // The proxy speaks the Messages API, so the normal SDK works against it with a bearer token.
      client = new Anthropic({
        baseURL: `${opts.serverUrl.replace(/\/$/, "")}/api/proxy`,
        apiKey: null,
        authToken: opts.hostedToken,
        defaultHeaders: opts.proMode ? { "x-dad-pro-mode": opts.proMode } : undefined,
      });
    } else {
      client = opts.apiKey ? new Anthropic({ apiKey: opts.apiKey }) : new Anthropic();
    }

    // Local models usually have much smaller context windows, so send a smaller snapshot.
    const snapshot = opts.snapshot ?? (await buildSnapshot(source, { maxChars: local ? 20_000 : undefined }));
    const [progress, memory] = await Promise.all([
      store.load(),
      opts.memoryStore ? opts.memoryStore.load().catch(() => null) : Promise.resolve(null),
    ]);
    return new InterviewSession(opts, client, source, store, snapshot, progress, [...(opts.history ?? [])], memory);
  }

  /** The conversation so far (to resume later with `history`). */
  get history(): History {
    return this.messages;
  }

  /** Starts the interview. The kickoff message is hidden from the user. */
  start(h: SessionHandlers) {
    return this.send(this.kickoff, h);
  }

  /** Sends one user message and runs the model (and any tool calls) until it replies. */
  async send(text: string, h: SessionHandlers): Promise<void> {
    const startLength = this.messages.length;
    this.messages.push({ role: "user", content: text });
    return this.run(h, startLength);
  }

  /** True when the last turn stopped partway (an error or a pause) and can be continued with resume(). */
  get canResume(): boolean {
    return this.messages.length > 0 && this.messages[this.messages.length - 1].role === "user";
  }

  /**
   * Continues a turn that stopped partway, without sending anything new: whatever was already paid for (answers,
   * tool results) is kept, and only the rest is run.
   */
  async resume(h: SessionHandlers): Promise<void> {
    if (!this.canResume) throw new Error("There's nothing to continue.");
    // On a refusal, drop back to before the user's last own message, as send() would.
    let startLength = this.messages.length - 1;
    for (let i = this.messages.length - 1; i >= 0; i--) {
      const m = this.messages[i];
      const own = m.role === "user" && (typeof m.content === "string" || m.content.some((b) => b.type === "text"));
      if (own) {
        startLength = i;
        break;
      }
    }
    return this.run(h, startLength);
  }

  private async run(h: SessionHandlers, startLength: number): Promise<void> {
    for (let step = 0; step < 15; step++) {
      if (step > 0 && this.opts.deadline && Date.now() > this.opts.deadline) throw new TurnPaused();
      const stream = this.createStream();
      stream.on("text", (delta: string) => h.onText(delta));
      let message: Anthropic.Beta.BetaMessage;
      try {
        message = (await stream.finalMessage()) as Anthropic.Beta.BetaMessage;
      } catch (err) {
        // A broken or cancelled stream is still billed for what was produced: report the partial usage, then fail.
        const partial = stream.currentMessage;
        if (partial?.usage) await Promise.resolve(h.onUsage?.(partial.usage, partial.model ?? "")).catch(() => undefined);
        throw err;
      }
      const charge = await h.onUsage?.(message.usage, message.model);

      if (message.stop_reason === "refusal") {
        // Drop this exchange so the conversation can continue cleanly.
        this.messages.length = startLength;
        h.onNotice?.("The model declined that one. Try rephrasing, or type /skip.");
        return;
      }

      let content = message.content;
      if (message.stop_reason === "max_tokens") {
        // A tool call cut off by the output cap is incomplete and would poison the next request: keep the rest.
        content = content.filter((b) => b.type !== "tool_use");
        if (!content.some((b) => b.type === "text")) {
          content = [...content, { type: "text", text: "(Dad ran out of room mid-thought.)", citations: null }];
        }
        this.messages.push({ role: "assistant", content });
        h.onNotice?.('Dad\'s answer got cut off. Say "go on" to continue.');
        return;
      }
      this.messages.push({ role: "assistant", content });
      const toolUses = content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (charge === STOP) {
        // Keep the response the user paid for; answer any pending tool calls so the history stays valid.
        if (message.stop_reason === "tool_use" && toolUses.length) {
          this.messages.push({
            role: "user",
            content: toolUses.map((b) => ({ type: "tool_result" as const, tool_use_id: b.id, content: "Paused: out of credit.", is_error: true })),
          });
        }
        h.onStopped?.();
        return;
      }
      if (message.stop_reason !== "tool_use" || toolUses.length === 0) return;

      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const block of toolUses) {
        const { content: out, isError } = await this.runToolSafely(block, h);
        results.push({ type: "tool_result", tool_use_id: block.id, content: out, is_error: isError });
      }
      this.messages.push({ role: "user", content: results });
    }
    h.onNotice?.("Dad got lost in your codebase. Say something to continue.");
  }

  /** The two SDK stream classes share this surface; narrowing to it lets both providers use one loop. */
  private createStream(): {
    on(event: "text", listener: (delta: string) => void): unknown;
    finalMessage(): Promise<Anthropic.Beta.BetaMessage | Anthropic.Message>;
    readonly currentMessage?: { usage: Anthropic.Beta.BetaUsage | Anthropic.Usage; model: string } | undefined;
  } {
    if (this.opts.provider === "openai-compatible") {
      const preset = PROVIDERS[this.opts.providerId!];
      return streamChat({
        baseUrl: preset.baseUrl!,
        apiKey: this.opts.apiKey!,
        model: (this.opts.model ?? preset.defaultModel)!,
        fallbackModels: this.opts.fallbackModels,
        messages: toChatMessages(this.system, this.messages),
        tools: toChatTools(TOOLS),
      });
    }
    const client = this.client!;
    if (this.local) {
      // Plain Messages API only: Ollama doesn't implement betas, fallbacks, effort, caching or strict tools.
      return client.messages.stream({
        model: this.opts.model ?? DEFAULT_LOCAL_MODEL,
        max_tokens: 8192,
        system: this.system as Anthropic.TextBlockParam[],
        tools: TOOLS.map(({ strict: _strict, ...tool }) => tool) as Anthropic.Tool[],
        messages: this.messages as Anthropic.MessageParam[],
      });
    }
    const model = this.opts.model ?? DEFAULT_MODEL;
    const mismatch = this.opts.thinkingMismatch === undefined ? "drop_block" : this.opts.thinkingMismatch;
    const betas: Anthropic.Beta.AnthropicBeta[] = [];
    // Haiku has no server-side refusal fallback; sending the option there would be rejected.
    if (supportsFallbacks(model)) betas.push("server-side-fallback-2026-07-01");
    if (mismatch) betas.push("thinking-binding-controls-2026-08-01");
    const cap = this.opts.maxTokens?.();
    return client.beta.messages.stream(
      {
        model,
        max_tokens: typeof cap === "number" && cap > 0 ? Math.floor(cap) : 64000,
        ...(betas.length ? { betas } : {}),
        ...(supportsFallbacks(model) ? { fallbacks: "default" as const } : {}),
        // Adaptive is what these models run anyway; it's spelled out so the mismatch setting can ride along.
        ...(mismatch ? { thinking: { type: "adaptive" as const, block_binding: { prefix_mismatch_behavior: mismatch } } } : {}),
        output_config: { effort: this.opts.effort ?? "medium" },
        cache_control: { type: "ephemeral" },
        system: this.systemWithCache(),
        tools: TOOLS,
        messages: this.messages,
      },
      this.opts.signal ? { signal: this.opts.signal } : undefined,
    );
  }

  /** System blocks as sent: the snapshot block carries its own (longer) cache marker. */
  private systemWithCache(): Anthropic.Beta.BetaTextBlockParam[] {
    const ttl = this.opts.snapshotCacheTtl === undefined ? "1h" : this.opts.snapshotCacheTtl;
    if (!ttl) return this.system;
    return this.system.map((block, i) => (i === 1 ? { ...block, cache_control: { type: "ephemeral" as const, ttl } } : block));
  }

  /**
   * If this exact read (same path and range) already happened in this conversation with the same result, say so
   * instead of paying for the same text twice. Looked up from the history, so it works across web requests too.
   */
  private earlierRead(path: string, start: unknown, end: unknown, content: string): boolean {
    const ids = new Set<string>();
    for (const m of this.messages) {
      if (m.role !== "assistant" || !Array.isArray(m.content)) continue;
      for (const b of m.content) {
        if (b.type !== "tool_use" || b.name !== "read_file") continue;
        const inp = (b.input ?? {}) as Record<string, unknown>;
        if (inp.path === path && inp.start_line === start && inp.end_line === end) ids.add(b.id);
      }
    }
    if (!ids.size) return false;
    for (const m of this.messages) {
      if (m.role !== "user" || !Array.isArray(m.content)) continue;
      for (const b of m.content) {
        if (b.type === "tool_result" && ids.has(b.tool_use_id) && b.content === content) return true;
      }
    }
    return false;
  }

  /** Runs a tool and turns any unexpected failure into an error result, so one bad read never ends the interview. */
  private async runToolSafely(block: Anthropic.Beta.BetaToolUseBlock, h: SessionHandlers): Promise<{ content: string; isError: boolean }> {
    try {
      return await this.runTool(block, h);
    } catch (err) {
      return { content: `Tool failed: ${err instanceof Error ? err.message.slice(0, 300) : "unknown error"}`, isError: true };
    }
  }

  private async runTool(block: Anthropic.Beta.BetaToolUseBlock, h: SessionHandlers): Promise<{ content: string; isError: boolean }> {
    const input = (block.input ?? {}) as Record<string, unknown>;
    const bad = (msg: string) => ({ content: `Invalid input: ${msg}`, isError: true });

    switch (block.name) {
      case "read_file": {
        if (!str(input.path)) return bad("path must be a string");
        const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
        const range = { start: num(input.start_line), end: num(input.end_line) };
        h.onToolUse?.("read", range.start || range.end ? `${input.path}:${range.start ?? 1}-${range.end ?? ""}` : input.path);
        const content = await readForModel(this.source, input.path, range);
        if (this.earlierRead(input.path, input.start_line, input.end_line, content)) {
          return { content: "Already shown earlier in this conversation, unchanged.", isError: false };
        }
        return { content, isError: false };
      }
      case "show_commit": {
        if (!str(input.hash)) return bad("hash must be a string");
        h.onToolUse?.("commit", input.hash);
        return { content: await commitForModel(this.source, input.hash), isError: false };
      }
      case "record_verdict": {
        const { topic, status, files, notes } = input;
        if (!str(topic) || !str(notes) || !["solid", "partial", "weak"].includes(status as string)) return bad("topic/status/notes");
        const fileList = Array.isArray(files) ? files.filter(str) : [];
        recordVerdict(this.progress, topic, status as Status, fileList, notes);
        await this.persist(h);
        await h.onVerdict?.({ topic, status: status as Status, notes });
        return { content: "Saved.", isError: false };
      }
      case "remember_habit": {
        const { habit, kind } = input;
        if (!str(habit) || (kind !== "weakness" && kind !== "strength")) return bad("habit and kind");
        if (!this.memory || !this.opts.memoryStore) return { content: "Memory is off for this session.", isError: false };
        if (!rememberHabit(this.memory, habit, kind, this.snapshot.name)) return bad("habit is too short");
        await this.opts.memoryStore.save(this.memory);
        return { content: "Remembered.", isError: false };
      }
      case "record_mock_score": {
        const { score, weakest } = input;
        if (typeof score !== "number" || score < 0 || score > 10 || !str(weakest)) return bad("score 0-10 and weakest");
        recordMock(this.progress, Math.round(score), weakest);
        await this.persist(h);
        await h.onMockScore?.(Math.round(score), weakest);
        return { content: "Saved.", isError: false };
      }
      default:
        return { content: `Unknown tool ${block.name}`, isError: true };
    }
  }

  private async persist(h: SessionHandlers) {
    if (await this.store.save(this.progress)) h.onProgressCreated?.(".disappointed-dad/");
  }
}
