import assert from "node:assert/strict";
import test from "node:test";

import { DOMAIN_OPERATIONS } from "../src/tools/catalog.js";

const EXPECTED_DOMAINS = [
  "health",
  "project",
  "assets",
  "composition",
  "layer",
  "property",
  "animation",
  "effect",
  "mask",
  "marker",
  "render",
  "batch",
  "script",
];

test("catalog exposes the exact compact domain surface", () => {
  assert.deepEqual(Object.keys(DOMAIN_OPERATIONS), EXPECTED_DOMAINS);
});

test("every operation declares complete validation metadata", () => {
  const bridgeCommands = new Set<string>();

  for (const [domain, operations] of Object.entries(DOMAIN_OPERATIONS)) {
    assert.ok(Object.keys(operations).length > 0, `${domain} has no operations`);

    for (const [operation, definition] of Object.entries(operations)) {
      assert.ok(Array.isArray(definition.required), `${domain}.${operation} required`);
      assert.ok(
        Array.isArray(definition.pathFields),
        `${domain}.${operation} pathFields`,
      );
      assert.equal(
        typeof definition.destructive,
        "boolean",
        `${domain}.${operation} destructive`,
      );

      if (definition.bridgeCommand !== null) {
        assert.equal(
          bridgeCommands.has(definition.bridgeCommand),
          false,
          `duplicate command ${definition.bridgeCommand}`,
        );
        bridgeCommands.add(definition.bridgeCommand);
      }
    }
  }
});

test("catalog includes maximum expansion operations", () => {
  assert.ok("open" in DOMAIN_OPERATIONS.project);
  assert.ok("set_proxy" in DOMAIN_OPERATIONS.assets);
  assert.ok("precompose" in DOMAIN_OPERATIONS.composition);
  assert.ok("set_spatial_tangents" in DOMAIN_OPERATIONS.animation);
  assert.ok("apply_preset" in DOMAIN_OPERATIONS.effect);
  assert.ok("render_frame" in DOMAIN_OPERATIONS.render);
  assert.ok("run" in DOMAIN_OPERATIONS.batch);
  assert.ok("execute" in DOMAIN_OPERATIONS.script);
});
