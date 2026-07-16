import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod/v4";

import { FileBridgeTransport } from "./bridge/file-transport.js";
import type { BridgeResult } from "./bridge/types.js";

const LEGACY_COMMANDS = [
  "listCompositions",
  "getProjectInfo",
  "getLayerInfo",
  "createComposition",
  "createTextLayer",
  "createShapeLayer",
  "createSolidLayer",
  "setLayerProperties",
  "setLayerKeyframe",
  "setLayerExpression",
  "applyEffect",
  "applyEffectTemplate",
  "bridgeTestEffects",
  "createCamera",
  "batchSetLayerProperties",
  "setCompositionProperties",
  "duplicateLayer",
  "deleteLayer",
  "setLayerMask",
] as const;

type TextContent = { type: "text"; text: string };

function text(value: unknown): TextContent {
  return {
    type: "text",
    text: typeof value === "string" ? value : JSON.stringify(value, null, 2),
  };
}

function bridgeResponse(result: BridgeResult) {
  return {
    content: [text(result)],
    isError: result.status === "error",
  };
}

export function createLegacyServer(
  transport: FileBridgeTransport,
): McpServer {
  const server = new McpServer({
    name: "AfterEffectsServer",
    version: "2.0.0-transport",
  });

  server.resource(
    "compositions",
    "aftereffects://compositions",
    async (uri) => {
      const result = await transport.execute("listCompositions", {}, {
        timeoutMs: 10_000,
      });
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    },
  );

  server.registerTool(
    "run-script",
    {
      description: "Queue a known legacy After Effects bridge command",
      inputSchema: {
        script: z.enum(LEGACY_COMMANDS),
        parameters: z
          .record(z.string(), z.unknown())
          .optional()
          .describe("Arguments passed to the selected legacy bridge command"),
      },
    },
    async ({ script, parameters = {} }) => {
      const request = transport.queue(script, parameters);
      return {
        content: [
          text({
            status: "queued",
            requestId: request.requestId,
            command: request.command,
            message:
              "The command is queued. Keep the MCP Bridge panel open, then use get-results or a correlated domain tool.",
          }),
        ],
      };
    },
  );

  server.tool(
    "get-results",
    "Read the latest bridge result without claiming request correlation",
    {},
    async () => {
      const result = transport.readLatest();
      return {
        content: [
          text(
            result ?? {
              status: "missing",
              message:
                "No result file exists. Open the After Effects bridge panel and run a command first.",
            },
          ),
        ],
      };
    },
  );

  server.tool(
    "get-help",
    "Show bridge setup and migration help",
    {},
    async () => ({
      content: [
        text({
          protocolVersion: 2,
          bridgeDirectory: transport.paths.directory,
          allowedLegacyCommands: LEGACY_COMMANDS,
          setup: [
            "Build the repository with npm run build.",
            "Install and open the ScriptUI panel in After Effects.",
            "Enable Allow Scripts to Write Files and Access Network.",
            "Prefer the ae_* domain tools on the Max branch.",
          ],
        }),
      ],
    }),
  );

  server.tool(
    "create-composition",
    "Create a composition and wait for its correlated bridge result",
    {
      name: z.string().min(1),
      width: z.number().int().min(4).max(30_000),
      height: z.number().int().min(4).max(30_000),
      pixelAspect: z.number().positive().optional(),
      duration: z.number().positive().max(108_000).optional(),
      frameRate: z.number().positive().max(240).optional(),
      backgroundColor: z
        .object({
          r: z.number().int().min(0).max(255),
          g: z.number().int().min(0).max(255),
          b: z.number().int().min(0).max(255),
        })
        .optional(),
    },
    async (input) => {
      const result = await transport.execute("createComposition", input, {
        timeoutMs: 10_000,
      });
      return bridgeResponse(result);
    },
  );

  server.prompt(
    "list-compositions",
    "List compositions in the current After Effects project",
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "List the compositions in the current After Effects project.",
          },
        },
      ],
    }),
  );

  return server;
}

export { LEGACY_COMMANDS };
