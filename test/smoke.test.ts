import assert from "node:assert/strict";
import test from "node:test";

test("test harness executes bundled TypeScript", () => {
  assert.equal(2 + 2, 4);
});
