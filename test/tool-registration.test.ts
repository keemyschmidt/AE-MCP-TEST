import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import type { BridgeResult } from "../src/bridge/types.js";
import {
  createDomainHandler,
  DOMAIN_TOOL_NAMES,
  registerDomainTools,
  type DomainTransport,
} from "../src/tools/register.js";

class RecordingTransport implements DomainTransport {
  readonly paths = {
    directory: "/tmp/ae-bridge",
    commandFile: "/tmp/ae-bridge/ae_command.json",
    resultFile: "/tmp/ae-bridge/ae_mcp_result.json",
  };
  calls: Array<{
    command: string;
    input: Record<string, unknown>;
    timeoutMs: number | undefined;
  }> = [];
  latest: unknown = null;
  nextResult: BridgeResult = {
    protocolVersion: 2,
    requestId: "request-1",
    command: "project.info",
    status: "success",
    completedAt: "2026-07-17T00:00:00.000Z",
    data: { projectName: "Test.aep" },
  };

  async execute(
    command: string,
    input: Record<string, unknown>,
    options: { timeoutMs?: number } = {},
  ): Promise<BridgeResult> {
    this.calls.push({ command, input, timeoutMs: options.timeoutMs });
    return { ...this.nextResult, command };
  }

  readLatest(): unknown {
    return this.latest;
  }
}

const environment = {
  allowUnsafeScript: false,
  allowedRoots: ["/tmp"],
  homeDirectory: "/tmp",
} as const;

test("project domain handler executes the catalogued bridge command", async () => {
  const transport = new RecordingTransport();
  const handler = createDomainHandler("project", transport, environment);

  const result = await handler({ operation: "info", input: {}, timeoutMs: 9000 });

  assert.deepEqual(transport.calls, [
    { command: "project.info", input: {}, timeoutMs: 9000 },
  ]);
  assert.equal(result.isError, false);
  assert.match(result.content[0].type === "text" ? result.content[0].text : "", /Test\.aep/);
});

test("health capabilities and latest result are local", async () => {
  const transport = new RecordingTransport();
  transport.latest = { legacy: true };
  const handler = createDomainHandler("health", transport, environment);

  const capabilities = await handler({ operation: "capabilities", input: {} });
  const latest = await handler({ operation: "latest_result", input: {} });

  assert.equal(transport.calls.length, 0);
  assert.match(
    capabilities.content[0].type === "text"
      ? capabilities.content[0].text
      : "",
    /"protocolVersion": 2/,
  );
  assert.match(
    latest.content[0].type === "text" ? latest.content[0].text : "",
    /"legacy": true/,
  );
});

test("bridge error envelopes become MCP tool errors", async () => {
  const transport = new RecordingTransport();
  transport.nextResult = {
    protocolVersion: 2,
    requestId: "request-2",
    command: "project.info",
    status: "error",
    completedAt: "2026-07-17T00:00:00.000Z",
    error: { message: "No project" },
  };

  const result = await createDomainHandler(
    "project",
    transport,
    environment,
  )({ operation: "info", input: {} });

  assert.equal(result.isError, true);
  assert.match(result.content[0].type === "text" ? result.content[0].text : "", /No project/);
});

test("render_frame returns PNG image content when the bridge output exists", async () => {
  const directory = mkdtempSync(join(tmpdir(), "ae-frame-"));
  try {
    const imagePath = join(directory, "frame.png");
    const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    writeFileSync(imagePath, pngHeader);

    const transport = new RecordingTransport();
    transport.nextResult = {
      protocolVersion: 2,
      requestId: "request-3",
      command: "render.render_frame",
      status: "success",
      completedAt: "2026-07-17T00:00:00.000Z",
      data: { path: imagePath, time: 1 },
    };

    const result = await createDomainHandler("render", transport, {
      ...environment,
      allowedRoots: [directory],
    })({ operation: "render_frame", input: { path: imagePath } });

    assert.equal(result.content.some((item) => item.type === "image"), true);
    const image = result.content.find((item) => item.type === "image");
    assert.equal(image?.type === "image" ? image.mimeType : "", "image/png");
    assert.equal(
      image?.type === "image" ? image.data : "",
      pngHeader.toString("base64"),
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("registerDomainTools registers exactly the compact names", () => {
  const names: string[] = [];
  const fakeServer = {
    registerTool(name: string) {
      names.push(name);
      return {};
    },
  };

  registerDomainTools(
    fakeServer as never,
    new RecordingTransport(),
    environment,
  );

  assert.deepEqual(names, DOMAIN_TOOL_NAMES);
});
