import assert from "node:assert/strict";
import { delimiter } from "node:path";
import test from "node:test";

import {
  UNSAFE_CONFIRMATION,
  validateDomainRequest,
} from "../src/tools/validation.js";

const environment = {
  allowUnsafeScript: false,
  allowedRoots: ["/allowed"],
  homeDirectory: "/home/tester",
} as const;

test("validation rejects unknown operations", () => {
  assert.throws(
    () =>
      validateDomainRequest(
        "project",
        { operation: "explode", input: {} },
        environment,
      ),
    /Unknown project operation: explode/,
  );
});

test("validation rejects missing required input", () => {
  assert.throws(
    () =>
      validateDomainRequest(
        "assets",
        { operation: "import", input: {} },
        environment,
      ),
    /assets\.import requires input\.path/,
  );
});

test("validation rejects relative, nul, and outside-root paths", () => {
  assert.throws(
    () =>
      validateDomainRequest(
        "assets",
        { operation: "import", input: { path: "relative/file.mov" } },
        environment,
      ),
    /must be absolute/,
  );
  assert.throws(
    () =>
      validateDomainRequest(
        "assets",
        { operation: "import", input: { path: "/allowed/bad\0.mov" } },
        environment,
      ),
    /contains a NUL byte/,
  );
  assert.throws(
    () =>
      validateDomainRequest(
        "assets",
        { operation: "import", input: { path: "/private/secret.mov" } },
        environment,
      ),
    /outside AE_MCP_ALLOWED_ROOTS/,
  );
});

test("validation accepts a normalized path inside an allowed root", () => {
  const result = validateDomainRequest(
    "assets",
    { operation: "import", input: { path: "/allowed/media/clip.mov" } },
    environment,
  );

  assert.equal(result.bridgeCommand, "assets.import");
  assert.equal(result.input.path, "/allowed/media/clip.mov");
});

test("render queue output paths use the same allowlist", () => {
  assert.throws(
    () =>
      validateDomainRequest(
        "render",
        {
          operation: "queue",
          input: { outputPath: "/private/render.mov" },
        },
        environment,
      ),
    /input\.outputPath is outside AE_MCP_ALLOWED_ROOTS/,
  );
});

test("destructive dry-run is propagated to the bridge input", () => {
  const result = validateDomainRequest(
    "composition",
    { operation: "remove", input: {}, dryRun: true },
    environment,
  );

  assert.equal(result.input.dryRun, true);
  assert.equal(result.destructive, true);
});

test("raw script requires both environment opt-in and exact confirmation", () => {
  const request = {
    operation: "execute",
    input: {
      script: "app.project.numItems",
      reason: "Read a value not exposed by a typed operation",
      confirmation: UNSAFE_CONFIRMATION,
    },
  };

  assert.throws(
    () => validateDomainRequest("script", request, environment),
    /AE_MCP_ALLOW_UNSAFE_SCRIPT=1/,
  );

  assert.throws(
    () =>
      validateDomainRequest(
        "script",
        {
          ...request,
          input: { ...request.input, confirmation: "yes" },
        },
        { ...environment, allowUnsafeScript: true },
      ),
    /exact confirmation phrase/,
  );

  const accepted = validateDomainRequest("script", request, {
    ...environment,
    allowUnsafeScript: true,
  });
  assert.equal(accepted.bridgeCommand, "script.execute");
});

test("batch validation normalizes nested operations and blocks recursion", () => {
  const result = validateDomainRequest(
    "batch",
    {
      operation: "run",
      input: {
        operations: [
          { domain: "project", operation: "info", input: {} },
          {
            domain: "composition",
            operation: "remove",
            input: {},
            dryRun: true,
          },
        ],
      },
    },
    environment,
  );

  assert.deepEqual(result.input.operations, [
    { command: "project.info", input: {} },
    { command: "composition.remove", input: { dryRun: true } },
  ]);

  assert.throws(
    () =>
      validateDomainRequest(
        "batch",
        {
          operation: "run",
          input: {
            operations: [
              { domain: "batch", operation: "run", input: { operations: [] } },
            ],
          },
        },
        environment,
      ),
    /Nested batch\.run is not allowed/,
  );
});

test("environment root lists resolve each path without map callback leakage", () => {
  const previous = process.env.AE_MCP_ALLOWED_ROOTS;
  process.env.AE_MCP_ALLOWED_ROOTS = ["/allowed", "/another"].join(delimiter);
  try {
    assert.doesNotThrow(() =>
      validateDomainRequest("project", { operation: "info", input: {} }),
    );
  } finally {
    if (previous === undefined) {
      delete process.env.AE_MCP_ALLOWED_ROOTS;
    } else {
      process.env.AE_MCP_ALLOWED_ROOTS = previous;
    }
  }
});
