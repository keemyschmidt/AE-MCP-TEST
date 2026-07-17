import { existsSync, readFileSync, statSync } from "node:fs";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import * as z from "zod/v4";

import type { BridgePaths } from "../bridge/paths.js";
import type { BridgeResult } from "../bridge/types.js";
import {
  DOMAIN_DESCRIPTIONS,
  DOMAIN_OPERATIONS,
  type DomainName,
} from "./catalog.js";
import {
  validateDomainRequest,
  type DomainRequest,
  type ValidationEnvironment,
} from "./validation.js";

export interface DomainTransport {
  readonly paths: BridgePaths;
  execute(
    command: string,
    input: Record<string, unknown>,
    options?: { timeoutMs?: number },
  ): Promise<BridgeResult>;
  readLatest(): unknown | null;
}

export const DOMAIN_TOOL_NAMES = Object.freeze(
  Object.keys(DOMAIN_OPERATIONS).map((domain) => `ae_${domain}`),
);

type DomainHandler = (request: DomainRequest) => Promise<CallToolResult>;

function text(value: unknown) {
  return {
    type: "text" as const,
    text: typeof value === "string" ? value : JSON.stringify(value, null, 2),
  };
}

function operationNames(domain: DomainName): string[] {
  return Object.keys(DOMAIN_OPERATIONS[domain]);
}

function capabilities(transport: DomainTransport): Record<string, unknown> {
  return {
    protocolVersion: 2,
    bridgeDirectory: transport.paths.directory,
    domains: Object.fromEntries(
      (Object.keys(DOMAIN_OPERATIONS) as DomainName[]).map((domain) => [
        domain,
        operationNames(domain),
      ]),
    ),
    safety: {
      unsafeScriptEnabled: process.env.AE_MCP_ALLOW_UNSAFE_SCRIPT === "1",
      allowedRootsConfigured: Boolean(process.env.AE_MCP_ALLOWED_ROOTS),
      telemetry: false,
      autoUpdate: false,
    },
  };
}

function maxImageBytes(): number {
  const parsed = Number.parseInt(process.env.AE_MCP_MAX_IMAGE_BYTES ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 10 * 1024 * 1024;
}

function pngContent(result: BridgeResult): CallToolResult["content"][number] | null {
  if (result.status !== "success" || !result.data || typeof result.data !== "object") {
    return null;
  }
  const imagePath = (result.data as Record<string, unknown>).path;
  if (
    typeof imagePath !== "string" ||
    !imagePath.toLowerCase().endsWith(".png") ||
    !existsSync(imagePath)
  ) {
    return null;
  }
  if (statSync(imagePath).size > maxImageBytes()) {
    return null;
  }

  const bytes = readFileSync(imagePath);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (bytes.length < signature.length || !bytes.subarray(0, 8).equals(signature)) {
    return null;
  }

  return {
    type: "image",
    data: bytes.toString("base64"),
    mimeType: "image/png",
  };
}

export function createDomainHandler(
  domain: DomainName,
  transport: DomainTransport,
  environment: ValidationEnvironment = {},
): DomainHandler {
  return async (request) => {
    try {
      const validated = validateDomainRequest(domain, request, environment);

      if (domain === "health" && request.operation === "capabilities") {
        return { content: [text(capabilities(transport))], isError: false };
      }
      if (domain === "health" && request.operation === "latest_result") {
        return {
          content: [
            text(
              transport.readLatest() ?? {
                status: "missing",
                message: "No bridge result has been written yet",
              },
            ),
          ],
          isError: false,
        };
      }
      if (!validated.bridgeCommand) {
        throw new Error(`No bridge command exists for ${domain}.${request.operation}`);
      }

      const result = await transport.execute(
        validated.bridgeCommand,
        validated.input,
        { timeoutMs: validated.timeoutMs },
      );
      const content: CallToolResult["content"] = [text(result)];
      if (domain === "render" && request.operation === "render_frame") {
        const image = pngContent(result);
        if (image) {
          content.push(image);
        }
      }

      return { content, isError: result.status === "error" };
    } catch (error) {
      return {
        content: [
          text({
            status: "error",
            domain,
            operation: request.operation,
            message: error instanceof Error ? error.message : String(error),
          }),
        ],
        isError: true,
      };
    }
  };
}

export function registerDomainTools(
  server: McpServer,
  transport: DomainTransport,
  environment: ValidationEnvironment = {},
): void {
  for (const domain of Object.keys(DOMAIN_OPERATIONS) as DomainName[]) {
    const operations = operationNames(domain);
    const handler = createDomainHandler(domain, transport, environment);

    server.registerTool(
      `ae_${domain}`,
      {
        description: `${DOMAIN_DESCRIPTIONS[domain]}. Operations: ${operations.join(", ")}`,
        inputSchema: {
          operation: z.string().describe(`One of: ${operations.join(", ")}`),
          input: z.record(z.string(), z.unknown()).optional(),
          timeoutMs: z.number().int().min(250).max(120_000).optional(),
          dryRun: z.boolean().optional(),
        },
      },
      async ({ operation, input = {}, timeoutMs, dryRun }) =>
        handler({ operation, input, timeoutMs, dryRun }),
    );
  }
}
