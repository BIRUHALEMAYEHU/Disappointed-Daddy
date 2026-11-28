import { test } from "node:test";
import assert from "node:assert/strict";
import { costMicroUsd, fmtUsd, priceFor, promptTokens } from "../lib/pricing.ts";

test("Opus 5.5: $4 in / $20 out per million tokens", () => {
  assert.equal(costMicroUsd({ input_tokens: 1_000_000 }, "claude-opus-5-5"), 4_000_000);
  assert.equal(costMicroUsd({ output_tokens: 1_000_000 }, "claude-opus-5-5"), 20_000_000);
});

test("cache reads are cheap; 5-minute writes cost 1.25x input, 1-hour writes 2x", () => {
  assert.equal(costMicroUsd({ cache_read_input_tokens: 1_000_000 }, "claude-opus-5-5"), 200_000);
  assert.equal(costMicroUsd({ cache_creation_input_tokens: 1_000_000 }, "claude-opus-5-5"), 5_000_000);
  const split = {
    cache_creation_input_tokens: 1_000_000,
    cache_creation: { ephemeral_5m_input_tokens: 500_000, ephemeral_1h_input_tokens: 500_000 },
  };
  assert.equal(costMicroUsd(split, "claude-opus-5-5"), 2_500_000 + 4_000_000);
  // No split reported: fall back to the TTL the request asked for.
  assert.equal(costMicroUsd({ cache_creation_input_tokens: 1_000_000 }, "claude-opus-5-5", null, { ttl: "1h" }), 8_000_000);
});

test("a typical interview turn costs cents, rounded up", () => {
  // 20k cached snapshot read + 2k fresh input + 600 output tokens
  const c = costMicroUsd({ cache_read_input_tokens: 20_000, input_tokens: 2_000, output_tokens: 600 }, "claude-opus-5-5");
  assert.equal(c, 4_000 + 8_000 + 12_000);
  assert.equal(costMicroUsd({ output_tokens: 1 }, "claude-haiku-5-5"), 1);
});

test("fallbacks: every attempt in usage.iterations is charged at its own model's price", () => {
  const usage = {
    input_tokens: 1_000, // top level covers only the final attempt and must not be added on top
    output_tokens: 1_000,
    iterations: [
      { type: "message", model: null, input_tokens: 1_000_000, output_tokens: 0 }, // the requested model, declined
      { type: "fallback_message", model: "claude-opus-4-8", input_tokens: 1_000_000, output_tokens: 1_000_000 },
    ],
  };
  assert.equal(costMicroUsd(usage, "claude-opus-5-5", "claude-opus-4-8"), 4_000_000 + 5_000_000 + 25_000_000);
});

test("without iterations, charge the model that served the response", () => {
  assert.equal(costMicroUsd({ output_tokens: 1_000_000 }, "claude-opus-5-5", "claude-sonnet-5-5"), 10_000_000);
});

test("Haiku 5.5 long-context tier applies above 100K prompt tokens", () => {
  assert.equal(costMicroUsd({ input_tokens: 100_000, output_tokens: 1_000_000 }, "claude-haiku-5-5"), 10_000 + 500_000);
  assert.equal(costMicroUsd({ input_tokens: 100_001 }, "claude-haiku-5-5"), Math.ceil(100_001 * 0.5));
  // Cached tokens count toward the threshold too.
  assert.equal(costMicroUsd({ input_tokens: 1_000, cache_read_input_tokens: 150_000 }, "claude-haiku-5-5"), 500 + 7_500);
});

test("unknown model: most expensive rate, so we never undercharge", () => {
  assert.equal(costMicroUsd({ output_tokens: 1_000_000 }, "some-new-model"), 40_000_000);
  assert.equal(priceFor("anthropic.claude-sonnet-5-5").output, 10);
});

test("missing or junk usage counts as zero", () => {
  assert.equal(costMicroUsd({}, "claude-opus-5-5"), 0);
  assert.equal(costMicroUsd({ input_tokens: -5, output_tokens: null, iterations: null }, "claude-opus-5-5"), 0);
  assert.equal(promptTokens({ input_tokens: 5, cache_read_input_tokens: 10, cache_creation_input_tokens: -3 }), 15);
});

test("formatting rounds down to cents", () => {
  assert.equal(fmtUsd(2_000_000), "$2.00");
  assert.equal(fmtUsd(1_999_999), "$1.99");
});
