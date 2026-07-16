import os from "node:os";
import path from "node:path";

export interface BridgePaths {
  directory: string;
  commandFile: string;
  resultFile: string;
}

export function resolveBridgePaths(directory?: string): BridgePaths {
  const resolvedDirectory = path.resolve(
    directory ??
      process.env.AE_MCP_BRIDGE_DIR ??
      path.join(os.homedir(), "Documents", "ae-mcp-bridge"),
  );

  return {
    directory: resolvedDirectory,
    commandFile: path.join(resolvedDirectory, "ae_command.json"),
    resultFile: path.join(resolvedDirectory, "ae_mcp_result.json"),
  };
}
