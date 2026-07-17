import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { FileBridgeTransport } from "../src/bridge/file-transport.js";
import { resolveBridgePaths } from "../src/bridge/paths.js";
import type { BridgeResult } from "../src/bridge/types.js";

function makeTempDirectory(): string {
  return mkdtempSync(join(tmpdir(), "ae-mcp-transport-"));
}

test("queue writes a protocol-v2 request with a unique request id", () => {
  const directory = makeTempDirectory();
  try {
    const transport = new FileBridgeTransport({ directory });
    const first = transport.queue("project.info", {});
    const second = transport.queue("project.info", { includeItems: true });

    assert.equal(first.protocolVersion, 2);
    assert.equal(first.status, "pending");
    assert.notEqual(first.requestId, second.requestId);
    assert.deepEqual(
      JSON.parse(readFileSync(join(directory, "ae_command.json"), "utf8")),
      second,
    );
    assert.equal(
      readdirSync(directory).some((name) => name.endsWith(".tmp")),
      false,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("waitForResult ignores another request before returning the exact match", async () => {
  const directory = makeTempDirectory();
  const resultFile = join(directory, "ae_mcp_result.json");
  try {
    const transport = new FileBridgeTransport({ directory });

    setTimeout(() => {
      writeFileSync(
        resultFile,
        JSON.stringify({
          protocolVersion: 2,
          requestId: "other",
          command: "project.info",
          status: "success",
          completedAt: new Date().toISOString(),
          data: { ignored: true },
        }),
      );
    }, 10);

    setTimeout(() => {
      writeFileSync(
        resultFile,
        JSON.stringify({
          protocolVersion: 2,
          requestId: "wanted",
          command: "project.info",
          status: "success",
          completedAt: new Date().toISOString(),
          data: { matched: true },
        }),
      );
    }, 30);

    const result = await transport.waitForResult("wanted", {
      timeoutMs: 250,
      pollMs: 5,
    });

    assert.deepEqual(result.data, { matched: true });
    assert.equal(result.requestId, "wanted");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("waitForResult times out with the expected request id", async () => {
  const directory = makeTempDirectory();
  try {
    const transport = new FileBridgeTransport({ directory });

    await assert.rejects(
      () =>
        transport.waitForResult("wanted", {
          timeoutMs: 30,
          pollMs: 5,
        }),
      /Timed out waiting for request wanted/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("execute serializes overlapping requests so command files are not overwritten", async () => {
  const directory = makeTempDirectory();
  class ConcurrencyProbeTransport extends FileBridgeTransport {
    active = 0;
    peak = 0;
    commands = new Map<string, string>();
    observed: string[] = [];

    override queue(command: string, args: Record<string, unknown> = {}) {
      const request = super.queue(command, args);
      this.commands.set(request.requestId, command);
      return request;
    }

    override async waitForResult<T = unknown>(
      requestId: string,
    ): Promise<BridgeResult<T>> {
      this.active += 1;
      this.peak = Math.max(this.peak, this.active);
      const command = this.commands.get(requestId) ?? "missing";
      this.observed.push(command);
      await new Promise((resolve) => setTimeout(resolve, 15));
      this.active -= 1;
      return {
        protocolVersion: 2,
        requestId,
        command,
        status: "success",
        completedAt: new Date().toISOString(),
      };
    }
  }

  try {
    const transport = new ConcurrencyProbeTransport({ directory });
    await Promise.all([
      transport.execute("project.info"),
      transport.execute("composition.list"),
    ]);

    assert.equal(transport.peak, 1);
    assert.deepEqual(transport.observed, ["project.info", "composition.list"]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("execute cancels a still-pending command after its result timeout", async () => {
  const directory = makeTempDirectory();
  try {
    const transport = new FileBridgeTransport({ directory });

    await assert.rejects(
      () =>
        transport.execute("layer.remove", { layerIndex: 1 }, {
          timeoutMs: 30,
          pollMs: 5,
        }),
      /Timed out waiting for request/,
    );

    const command = JSON.parse(
      readFileSync(join(directory, "ae_command.json"), "utf8"),
    ) as { command: string; status: string };
    assert.equal(command.command, "layer.remove");
    assert.equal(command.status, "cancelled");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("readLatest preserves an upstream legacy result", () => {
  const directory = makeTempDirectory();
  try {
    const legacy = {
      _commandExecuted: "listCompositions",
      _responseTimestamp: "2026-07-16T00:00:00.000Z",
      compositions: [],
    };
    writeFileSync(
      join(directory, "ae_mcp_result.json"),
      JSON.stringify(legacy),
    );

    const transport = new FileBridgeTransport({ directory });
    assert.deepEqual(transport.readLatest(), legacy);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("resolveBridgePaths honors an explicit directory", () => {
  const paths = resolveBridgePaths("/tmp/custom-ae-bridge");
  assert.equal(paths.directory, "/tmp/custom-ae-bridge");
  assert.equal(paths.commandFile, "/tmp/custom-ae-bridge/ae_command.json");
  assert.equal(paths.resultFile, "/tmp/custom-ae-bridge/ae_mcp_result.json");
});
