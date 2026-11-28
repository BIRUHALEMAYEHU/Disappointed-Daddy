import type { Usage } from "./pricing";

/**
 * Passes a Messages API server-sent-event stream through unchanged while reading its token usage:
 * `message_start` carries the input-side usage (including the cache-write split by TTL) and the model,
 * `message_delta` the final output tokens and `iterations` (one entry per billed attempt, e.g. fallbacks).
 *
 * The upstream is always read to the end, even if the client disconnects: Anthropic bills the whole response, so
 * we charge the whole response (and nobody can get answers free by hanging up at the right moment). The client's
 * stream is closed first and `onDone` runs right after, exactly once; `done` resolves when it has finished, so the
 * route can keep the function alive for it with `after(done)`.
 */
export function meterSse(
  upstream: ReadableStream<Uint8Array>,
  onDone: (usage: Usage, model: string | null) => Promise<void>,
  onError: (err: unknown) => Promise<void> | void = () => undefined,
): { stream: ReadableStream<Uint8Array>; done: Promise<void> } {
  const decoder = new TextDecoder();
  const usage: Usage = {};
  let model: string | null = null;
  let buffer = "";
  let clientGone = false;

  const absorb = (line: string) => {
    if (!line.startsWith("data:")) return;
    try {
      const event = JSON.parse(line.slice(5).trim()) as {
        type?: string;
        message?: { model?: string; usage?: Usage };
        usage?: Usage;
      };
      const u = event.type === "message_start" ? event.message?.usage : event.type === "message_delta" ? event.usage : undefined;
      if (event.type === "message_start" && event.message?.model) model = event.message.model;
      if (!u) return;
      // Later events report cumulative totals, so keep the latest value of each field.
      for (const k of ["input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"] as const) {
        if (typeof u[k] === "number") usage[k] = u[k];
      }
      if (u.cache_creation && typeof u.cache_creation === "object") usage.cache_creation = u.cache_creation;
      // The latest array replaces earlier ones: it lists every attempt so far.
      if (Array.isArray(u.iterations)) usage.iterations = u.iterations;
    } catch {
      /* not JSON (ping etc.): ignore */
    }
  };

  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
    cancel() {
      // Keep reading upstream (below) so the real usage is known; just stop sending to this client.
      clientGone = true;
    },
  });

  const send = (fn: () => void) => {
    if (clientGone) return;
    try {
      fn();
    } catch {
      clientGone = true; // the client went away between checks
    }
  };

  const done = (async () => {
    const reader = upstream.getReader();
    try {
      for (;;) {
        const { value, done: ended } = await reader.read();
        if (ended) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          absorb(buffer.slice(0, nl).replace(/\r$/, ""));
          buffer = buffer.slice(nl + 1);
        }
        send(() => controller.enqueue(value));
      }
      if (buffer) absorb(buffer.replace(/\r$/, ""));
      send(() => controller.close());
    } catch (err) {
      send(() => controller.error(err));
    }
    try {
      await onDone(usage, model);
    } catch (err) {
      console.error("usage metering failed", err instanceof Error ? err.message : err);
      await Promise.resolve(onError(err)).catch(() => undefined);
    }
  })();

  return { stream, done };
}
