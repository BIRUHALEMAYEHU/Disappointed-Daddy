import { test } from "node:test";
import assert from "node:assert/strict";
import { meterSse } from "../lib/meter.ts";

const enc = new TextEncoder();
const sse = (chunks) =>
  new ReadableStream({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });

const START =
  'event: message_start\ndata: {"type":"message_start","message":{"model":"claude-opus-5-5","usage":{"input_tokens":120,"cache_read_input_tokens":20000,"cache_creation_input_tokens":3000,"cache_creation":{"ephemeral_5m_input_tokens":1000,"ephemeral_1h_input_tokens":2000},"output_tokens":1}}}\n\n';
const DELTA = 'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi"}}\n\n';
const END =
  'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":640,"iterations":[{"type":"message","model":null,"input_tokens":120,"output_tokens":640}]}}\n\n';

test("passes bytes through unchanged and reports final usage once", async () => {
  const calls = [];
  // Split an event across chunks to prove line buffering works.
  const { stream, done } = meterSse(sse([START.slice(0, 50), START.slice(50), DELTA, END]), async (u, m) => calls.push({ u, m }));
  const text = await new Response(stream).text();
  await done;
  assert.equal(text, START + DELTA + END);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].m, "claude-opus-5-5");
  assert.equal(calls[0].u.output_tokens, 640);
  assert.equal(calls[0].u.cache_read_input_tokens, 20000);
});

test("keeps the cache-write split from message_start and iterations from message_delta", async () => {
  const calls = [];
  const { stream, done } = meterSse(sse([START, END]), async (u) => calls.push(u));
  await new Response(stream).text();
  await done;
  assert.deepEqual(calls[0].cache_creation, { ephemeral_5m_input_tokens: 1000, ephemeral_1h_input_tokens: 2000 });
  assert.equal(calls[0].iterations.length, 1);
});

test("client disconnect: upstream is still read to the end and the full usage charged once", async () => {
  const calls = [];
  const { stream, done } = meterSse(sse([START, DELTA, END]), async (u) => calls.push(u));
  const reader = stream.getReader();
  await reader.read(); // first chunk only, then hang up
  await reader.cancel();
  await done;
  assert.equal(calls.length, 1);
  assert.equal(calls[0].output_tokens, 640, "the whole response was produced, so the whole response is charged");
});

test("ignores junk lines and pings", async () => {
  const calls = [];
  const { stream, done } = meterSse(sse(["event: ping\ndata: {}\n\n", "data: not json\n\n", START, END]), async (u) => calls.push(u));
  await new Response(stream).text();
  await done;
  assert.equal(calls[0].output_tokens, 640);
});

test("a metering failure never breaks the stream", async () => {
  const { stream, done } = meterSse(sse([START, END]), async () => {
    throw new Error("db down");
  });
  const text = await new Response(stream).text();
  await done; // must resolve, not reject
  assert.equal(text, START + END);
});
