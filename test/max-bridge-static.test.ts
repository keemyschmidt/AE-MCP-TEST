import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { DOMAIN_OPERATIONS } from "../src/tools/catalog.js";

const source = readFileSync(
  new URL("../src/scripts/mcp-bridge-max.jsx", import.meta.url),
  "utf8",
);

test("Max bridge dispatches every nonlocal catalog command", () => {
  for (const [domain, operations] of Object.entries(DOMAIN_OPERATIONS)) {
    for (const [operation, definition] of Object.entries(operations)) {
      if (definition.bridgeCommand !== null) {
        assert.match(
          source,
          new RegExp(
            `["']${definition.bridgeCommand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`,
          ),
          `missing ${domain}.${operation}`,
        );
      }
    }
  }
});

test("Max bridge contains correlation, resolvers, replay protection, and undo batching", () => {
  for (const symbol of [
    "dispatchMaxCommand",
    "resolveComp",
    "resolveLayer",
    "resolveProperty",
    "writeResultAtomically",
    "lastHandledRequestId",
    "app.beginUndoGroup",
    "app.endUndoGroup",
    "saveFrameToPng",
  ]) {
    assert.match(source, new RegExp(symbol.replaceAll(".", "\\.")), symbol);
  }
});

test("Max bridge has no network, shell, elevation, telemetry, or removed test command", () => {
  assert.doesNotMatch(source, /\bSocket\b|system\.callSystem|https?:\/\//);
  assert.doesNotMatch(source, /\bsudo\b|\bRunAs\b|PostHog|telemetry/i);
  assert.doesNotMatch(source, /test-animation/);
});
