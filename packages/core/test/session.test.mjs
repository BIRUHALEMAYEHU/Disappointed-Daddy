import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { emptyProgress, InterviewSession, STOP } from "../dist/index.js";

// A fake Anthropic API: each call to /v1/messages returns the next scripted streamed message.
const realFetch = globalThis.fetch;
let requests = [];
afterEach(() => {
  globalThis.fetch = realFetch;
  requests = [];
});

function sseFor({ blocks, stop, usage = { input_tokens: 10, output_tokens: 5 } }) {
  const ev = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  let out = ev("message_start", {
    message: { id: "msg_1", type: "message", role: "assistant", model: "claude-sonnet-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { ...usage, output_tokens: 1 } },
  });
  blocks.forEach((b, index) => {
    if (b.type === "text") {
      out += ev("content_block_start", { index, content_block: { type: "text", text: "" } });
      out += ev("content_block_delta", { index, delta: { type: "text_delta", text: b.text } });
    } else {
      out += ev("content_block_start", { index, content_block: { type: "tool_use", id: b.id, name: b.name, input: {} } });
      out += ev("content_block_delta", { index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } });
    }
    out += ev("content_block_stop", { index });
  });
  out += ev("message_delta", { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: usage.output_tokens } });
  out += ev("message_stop", {});
  return out;
}

function fakeApi(script) {
  let i = 0;
  globalThis.fetch = async (url, init) => {
    requests.push(JSON.parse(init.body));
    const body = sseFor(script[Math.min(i++, script.length - 1)]);
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
  };
}

const source = {
  name: "demo",
  listFiles: async () => ["a.ts"],
  readFile: async () => {
    throw new Error("disk on fire");
  },
  gitSummary: async () => null,
  showCommit: async () => null,
};
const store = { load: async () => emptyProgress("demo"), save: async () => false };

const session = (extra = {}) =>
  InterviewSession.create({
    source,
    snapshot: { name: "demo", fileCount: 1, text: "tree" },
    progressStore: store,
    mode: "talk",
    voice: "dad",
    provider: "anthropic",
    apiKey: "sk-ant-test",
    model: "claude-sonnet-5-5",
    ...extra,
  });

const handlers = (extra = {}) => ({ onText: () => {}, ...extra });

test("requests carry the thinking safety net and the per-call output cap", async () => {
  fakeApi([{ blocks: [{ type: "text", text: "Hello" }], stop: "end_turn" }]);
  const s = await session({ maxTokens: () => 4321 });
  await s.start(handlers());
  const r = requests[0];
  assert.deepEqual(r.thinking, { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } });
  assert.equal(r.max_tokens, 4321);
});

test("thinkingMismatch: null sends no thinking field", async () => {
  fakeApi([{ blocks: [{ type: "text", text: "Hello" }], stop: "end_turn" }]);
  const s = await session({ thinkingMismatch: null });
  await s.start(handlers());
  assert.equal(requests[0].thinking, undefined);
});

test("a failing tool becomes an error result instead of ending the interview", async () => {
  fakeApi([
    { blocks: [{ type: "tool_use", id: "tu_1", name: "read_file", input: { path: "a.ts" } }], stop: "tool_use" },
    { blocks: [{ type: "text", text: "Never mind." }], stop: "end_turn" },
  ]);
  const s = await session();
  await s.start(handlers());
  const toolTurn = s.history[2];
  assert.equal(toolTurn.role, "user");
  assert.equal(toolTurn.content[0].is_error, true);
  assert.equal(s.history.at(-1).role, "assistant");
});

test("out of credit (onUsage returns STOP): the paid answer is kept and pending tools are closed", async () => {
  fakeApi([{ blocks: [{ type: "text", text: "Let me look." }, { type: "tool_use", id: "tu_9", name: "read_file", input: { path: "a.ts" } }], stop: "tool_use" }]);
  let stopped = false;
  const s = await session();
  await s.start(handlers({ onUsage: () => STOP, onStopped: () => (stopped = true) }));
  assert.equal(requests.length, 1, "no further model calls");
  assert.equal(stopped, true);
  assert.equal(s.history[1].role, "assistant", "the paid response is in history");
  assert.equal(s.history[2].content[0].tool_use_id, "tu_9");
  assert.equal(s.history[2].content[0].is_error, true);
});

test("a tool call cut off at max_tokens is dropped so the next turn isn't poisoned", async () => {
  fakeApi([{ blocks: [{ type: "text", text: "So about your" }, { type: "tool_use", id: "tu_2", name: "read_file", input: { path: "a.ts" } }], stop: "max_tokens" }]);
  const notices = [];
  const s = await session();
  await s.start(handlers({ onNotice: (n) => notices.push(n) }));
  const last = s.history.at(-1);
  assert.equal(last.role, "assistant");
  assert.ok(!last.content.some((b) => b.type === "tool_use"));
  assert.equal(requests.length, 1, "the cut-off tool is not run");
  assert.match(notices[0], /cut off/);
});

test("the snapshot block carries a 1-hour cache marker; the conversation keeps the default", async () => {
  fakeApi([{ blocks: [{ type: "text", text: "Hi" }], stop: "end_turn" }]);
  const s = await session();
  await s.start(handlers());
  const r = requests[0];
  assert.deepEqual(r.system[1].cache_control, { type: "ephemeral", ttl: "1h" });
  assert.equal(r.system[0].cache_control, undefined);
  assert.deepEqual(r.cache_control, { type: "ephemeral" });
});

test("re-reading the same unchanged file returns a short note instead of the text again", async () => {
  const files = { "a.ts": "export const a = 1;" };
  const readable = { ...source, readFile: async (p) => files[p] ?? null };
  fakeApi([
    { blocks: [{ type: "tool_use", id: "t1", name: "read_file", input: { path: "a.ts" } }], stop: "tool_use" },
    { blocks: [{ type: "tool_use", id: "t2", name: "read_file", input: { path: "a.ts" } }], stop: "tool_use" },
    { blocks: [{ type: "text", text: "Done." }], stop: "end_turn" },
  ]);
  const s = await session({ source: readable });
  await s.start(handlers());
  const results = s.history.filter((m) => m.role === "user" && Array.isArray(m.content)).map((m) => m.content[0].content);
  assert.equal(results[0], "export const a = 1;");
  assert.match(results[1], /Already shown earlier/);
});

test("a turn past its deadline pauses before the next model call, and resume() finishes it without repeating work", async () => {
  const files = { "a.ts": "export const a = 1;" };
  const readable = { ...source, readFile: async (p) => files[p] ?? null };
  fakeApi([
    { blocks: [{ type: "tool_use", id: "t1", name: "read_file", input: { path: "a.ts" } }], stop: "tool_use" },
    { blocks: [{ type: "text", text: "Now tell me why." }], stop: "end_turn" },
  ]);
  const { TurnPaused } = await import("../dist/index.js");
  const s = await session({ source: readable, deadline: Date.now() - 1 });
  await assert.rejects(s.start(handlers()), (e) => e instanceof TurnPaused);
  assert.equal(requests.length, 1, "paused before the second call");
  assert.equal(s.canResume, true);

  // Continue in a fresh session from the saved history, as the web does on the next request.
  const s2 = await session({ source: readable, history: s.history });
  await s2.resume(handlers());
  assert.equal(requests.length, 2, "only the remaining call is made");
  assert.equal(s2.history.at(-1).role, "assistant");
  assert.equal(s2.canResume, false);
});

test("resume refuses when there is nothing to continue", async () => {
  fakeApi([{ blocks: [{ type: "text", text: "Hi" }], stop: "end_turn" }]);
  const s = await session();
  await s.start(handlers());
  await assert.rejects(s.resume(handlers()), /nothing to continue/i);
});
