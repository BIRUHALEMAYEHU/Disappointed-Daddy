import { test } from "node:test";
import assert from "node:assert/strict";
import { commitFromPin } from "../lib/pincheck.ts";

const sha = "a".repeat(40);
const good = { k: "pin", u: 7, r: "me/api", s: sha };

test("a pin only works for the user and repo it was made for", () => {
  assert.equal(commitFromPin(good, 7, "Me/API"), sha);
  assert.equal(commitFromPin(good, 8, "me/api"), null, "another user");
  assert.equal(commitFromPin(good, 7, "me/other"), null, "another repo");
});

test("anything that isn't a pin is rejected", () => {
  assert.equal(commitFromPin(null, 7, "me/api"), null);
  assert.equal(commitFromPin({ uid: 7 }, 7, "me/api"), null, "a session cookie payload is not a pin");
  assert.equal(commitFromPin({ ...good, s: "main" }, 7, "me/api"), null, "branch names are not commits");
  assert.equal(commitFromPin({ ...good, s: "A".repeat(40) }, 7, "me/api"), null);
});
