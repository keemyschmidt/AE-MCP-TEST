import {
  copyFileSync,
  existsSync,
  mkdirSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { joinForPlatform, resolveInstallTarget } from "./paths.js";

export interface InstallBridgeOptions {
  source?: string;
  target?: string;
  version?: string;
  platform?: NodeJS.Platform;
  dryRun?: boolean;
}

export interface InstallerDependencies {
  existsSync: (candidate: string) => boolean;
  mkdirSync: (directory: string, options: { recursive: true }) => unknown;
  copyFileSync: (source: string, destination: string) => void;
}

export interface InstallBridgeResult {
  source: string;
  targetDirectory: string;
  destination: string;
  copied: boolean;
  dryRun: boolean;
}

export interface InstallerLogger {
  log(message: string): void;
  error(message: string): void;
}

const defaultDependencies: InstallerDependencies = {
  existsSync,
  mkdirSync,
  copyFileSync,
};

function defaultPanelSource(): string {
  return path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "scripts",
    "mcp-bridge-max.jsx",
  );
}

function quotePosix(value: string): string {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}

function quoteWindows(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function manualCopyCommand(
  platform: NodeJS.Platform,
  source: string,
  destination: string,
): string {
  if (platform === "win32") {
    return `Copy-Item -LiteralPath ${quoteWindows(source)} -Destination ${quoteWindows(destination)} -Force`;
  }
  return `cp -- ${quotePosix(source)} ${quotePosix(destination)}`;
}

export function installBridge(
  options: InstallBridgeOptions,
  dependencies: InstallerDependencies = defaultDependencies,
): InstallBridgeResult {
  const platform = options.platform ?? process.platform;
  const source = options.source ?? defaultPanelSource();
  if (!dependencies.existsSync(source)) {
    throw new Error(
      `Max panel source does not exist: ${source}. Run the build before installation.`,
    );
  }

  const targetDirectory = resolveInstallTarget({
    platform,
    target: options.target,
    version: options.version,
    exists: dependencies.existsSync,
  });
  const destination = joinForPlatform(
    platform,
    targetDirectory,
    "mcp-bridge-max.jsx",
  );
  const result: InstallBridgeResult = {
    source,
    targetDirectory,
    destination,
    copied: false,
    dryRun: options.dryRun === true,
  };
  if (result.dryRun) return result;

  try {
    dependencies.mkdirSync(targetDirectory, { recursive: true });
    dependencies.copyFileSync(source, destination);
    return { ...result, copied: true };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new Error(
      [
        `Unable to copy the Max panel: ${message}`,
        `Source: ${source}`,
        `Destination: ${destination}`,
        `Manual copy command: ${manualCopyCommand(platform, source, destination)}`,
      ].join("\n"),
      { cause },
    );
  }
}

function readValue(argv: string[], index: number, flag: string): string {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} requires a value`);
  }
  return value;
}

export function parseInstallerArguments(argv: string[]):
  | InstallBridgeOptions
  | { help: true } {
  const options: InstallBridgeOptions = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--dry-run") options.dryRun = true;
    else if (argument === "--target") {
      options.target = readValue(argv, index, argument);
      index += 1;
    } else if (argument === "--version") {
      options.version = readValue(argv, index, argument);
      index += 1;
    } else if (argument === "--help" || argument === "-h") {
      return { help: true };
    } else {
      throw new Error(`Unknown installer argument: ${argument}`);
    }
  }
  return options;
}

export function runInstallerCli(
  argv: string[],
  logger: InstallerLogger = console,
): number {
  try {
    const parsed = parseInstallerArguments(argv);
    if ("help" in parsed) {
      logger.log(
        "Usage: install-bridge [--dry-run] [--version YEAR] [--target 'ScriptUI Panels directory']",
      );
      return 0;
    }
    const result = installBridge(parsed);
    logger.log(`${result.dryRun ? "Would install" : "Installed"}: ${result.source}`);
    logger.log(`Destination: ${result.destination}`);
    logger.log(
      "Next: restart After Effects, enable script file access, then open Window > mcp-bridge-max.jsx",
    );
    return 0;
  } catch (error) {
    logger.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}
