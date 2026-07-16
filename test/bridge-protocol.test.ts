import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const panelSource = readFileSync(
  new URL("../src/scripts/mcp-bridge-auto.jsx", import.meta.url),
  "utf8",
);

test("legacy bridge writes protocol-v2 correlated result envelopes", () => {
  assert.match(panelSource, /protocolVersion/);
  assert.match(panelSource, /requestId/);
  assert.match(panelSource, /writeResultAtomically/);
  assert.match(panelSource, /completedAt/);
});

test("legacy bridge does not dispatch the removed test-animation command", () => {
  assert.doesNotMatch(panelSource, /case\s+["']test-animation["']/);
});
