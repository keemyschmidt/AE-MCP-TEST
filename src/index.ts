import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { FileBridgeTransport } from "./bridge/file-transport.js";
import { createLegacyServer } from "./legacy-server.js";
import { registerDomainTools } from "./tools/register.js";

async function main(): Promise<void> {
  const bridge = new FileBridgeTransport();
  const server = createLegacyServer(bridge);
  registerDomainTools(server, bridge);
  const transport = new StdioServerTransport();

  console.error("After Effects MCP server starting with bridge protocol V2");
  console.error(`Bridge directory: ${bridge.paths.directory}`);
  await server.connect(transport);
}

main().catch((error: unknown) => {
  console.error("Fatal After Effects MCP error:", error);
  process.exitCode = 1;
});
