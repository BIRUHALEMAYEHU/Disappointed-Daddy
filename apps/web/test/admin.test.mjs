import { test } from "node:test";
import assert from "node:assert/strict";
import { adminIds, isAdmin } from "../lib/admin.ts";

test("only listed numeric GitHub IDs are admins", () => {
  assert.deepEqual([...adminIds(" 123, abc ,456,,")], ["123", "456"]);
  assert.equal(isAdmin({ githubId: "123" }, "123,456"), true);
  assert.equal(isAdmin({ githubId: "789" }, "123,456"), false);
  assert.equal(isAdmin({ githubId: "123" }, ""), false, "empty = nobody");
  assert.equal(isAdmin(null, "123"), false);
});

test("error messages are scrubbed of keys and long blobs, and capped", async () => {
  const { scrubMessage } = await import("../lib/scrub.ts");
  const out = scrubMessage("bad key sk-ant-api03-abcdefghijklmnop and token dd_abcdefghijklmnopqrstu in\n\nlog " + "Q".repeat(60));
  assert.ok(!out.includes("sk-ant-api03"));
  assert.ok(!out.includes("dd_abcdefghijklmnopqrstu"));
  assert.ok(out.includes("[key]") && out.includes("[blob]"));
  assert.ok(!out.includes("\n"));
  assert.equal(scrubMessage("x ".repeat(400)).length <= 300, true);
});
