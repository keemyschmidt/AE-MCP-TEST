import { randomUUID } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";

import { resolveBridgePaths, type BridgePaths } from "./paths.js";
import {
  isBridgeResult,
  type BridgeRequest,
  type BridgeResult,
} from "./types.js";

export interface FileBridgeTransportOptions {
  directory?: string;
  defaultTimeoutMs?: number;
  defaultPollMs?: number;
}

export interface WaitForResultOptions {
  timeoutMs?: number;
  pollMs?: number;
}

export interface ExecuteOptions extends WaitForResultOptions {}

function parseJsonFile(file: string): unknown {
  const content = readFileSync(file, "utf8");
  return JSON.parse(content) as unknown;
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function atomicWriteJson(file: string, value: unknown): void {
  const temporaryFile = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporaryFile, `${JSON.stringify(value, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
    chmodSync(temporaryFile, 0o600);
    renameSync(temporaryFile, file);
  } catch (error) {
    rmSync(temporaryFile, { force: true });
    throw error;
  }
}

export class FileBridgeTransport {
  readonly paths: BridgePaths;
  private readonly defaultTimeoutMs: number;
  private readonly defaultPollMs: number;
  private executionTail: Promise<void> = Promise.resolve();

  constructor(options: FileBridgeTransportOptions = {}) {
    this.paths = resolveBridgePaths(options.directory);
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 10_000;
    this.defaultPollMs = options.defaultPollMs ?? 100;
    mkdirSync(this.paths.directory, { recursive: true, mode: 0o700 });
  }

  queue(
    command: string,
    args: Record<string, unknown> = {},
  ): BridgeRequest {
    if (!command.trim()) {
      throw new Error("Bridge command must not be empty");
    }

    const request: BridgeRequest = {
      protocolVersion: 2,
      requestId: randomUUID(),
      command,
      args,
      issuedAt: new Date().toISOString(),
      status: "pending",
    };

    atomicWriteJson(this.paths.commandFile, request);
    return request;
  }

  readLatest(): unknown | null {
    if (!existsSync(this.paths.resultFile)) {
      return null;
    }

    return parseJsonFile(this.paths.resultFile);
  }

  private cancelPending(requestId: string): void {
    if (!existsSync(this.paths.commandFile)) return;
    try {
      const candidate = parseJsonFile(this.paths.commandFile);
      if (!candidate || typeof candidate !== "object") return;
      const command = candidate as Record<string, unknown>;
      if (
        command.protocolVersion !== 2 ||
        command.requestId !== requestId ||
        command.status !== "pending"
      ) {
        return;
      }
      atomicWriteJson(this.paths.commandFile, {
        ...command,
        status: "cancelled",
        cancelledAt: new Date().toISOString(),
      });
    } catch {
      // Preserve the original timeout; the panel also ignores non-pending files.
    }
  }

  async waitForResult<T = unknown>(
    requestId: string,
    options: WaitForResultOptions = {},
  ): Promise<BridgeResult<T>> {
    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;
    const pollMs = options.pollMs ?? this.defaultPollMs;
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      if (existsSync(this.paths.resultFile)) {
        try {
          const candidate = parseJsonFile(this.paths.resultFile);
          if (isBridgeResult(candidate) && candidate.requestId === requestId) {
            return candidate as BridgeResult<T>;
          }
        } catch {
          // The panel may be between write and rename on a networked folder.
        }
      }

      await sleep(pollMs);
    }

    throw new Error(`Timed out waiting for request ${requestId}`);
  }

  execute<T = unknown>(
    command: string,
    args: Record<string, unknown> = {},
    options: ExecuteOptions = {},
  ): Promise<BridgeResult<T>> {
    const operation = this.executionTail.then(async () => {
      const request = this.queue(command, args);
      try {
        return await this.waitForResult<T>(request.requestId, options);
      } catch (error) {
        this.cancelPending(request.requestId);
        throw error;
      }
    });
    this.executionTail = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }
}
