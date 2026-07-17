import { accessSync, constants, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { findAfterEffectsInstallations } from "./install/paths.js";

export type DoctorStatus = "pass" | "warn" | "fail";

export interface DoctorCheck {
  name: string;
  status: DoctorStatus;
  message: string;
  details?: unknown;
}

export interface DoctorReport {
  ok: boolean;
  checks: DoctorCheck[];
}

export interface DoctorOptions {
  rootDirectory?: string;
}

export interface DoctorDependencies {
  platform: NodeJS.Platform;
  nodeVersion: string;
  homeDirectory: string;
  env: NodeJS.ProcessEnv;
  existsSync: (candidate: string) => boolean;
  accessSync: (candidate: string, mode?: number) => void;
}

const defaultDependencies: DoctorDependencies = {
  platform: process.platform,
  nodeVersion: process.version,
  homeDirectory: os.homedir(),
  env: process.env,
  existsSync,
  accessSync,
};

function pathApi(platform: NodeJS.Platform): typeof path.posix {
  return platform === "win32" ? path.win32 : path.posix;
}

function defaultRootDirectory(): string {
  const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
  return path.basename(moduleDirectory) === "build"
    ? path.dirname(moduleDirectory)
    : process.cwd();
}

function buildCheck(
  name: string,
  file: string,
  dependencies: DoctorDependencies,
): DoctorCheck {
  return dependencies.existsSync(file)
    ? { name, status: "pass", message: `Found ${file}` }
    : { name, status: "fail", message: `Missing ${file}; run the build` };
}

function bridgeDirectoryCheck(
  directory: string,
  dependencies: DoctorDependencies,
): DoctorCheck {
  const pathModule = pathApi(dependencies.platform);
  const writableCandidate = dependencies.existsSync(directory)
    ? directory
    : pathModule.dirname(directory);
  try {
    dependencies.accessSync(writableCandidate, constants.W_OK);
    return {
      name: "bridgeDirectory",
      status: "pass",
      message: dependencies.existsSync(directory)
        ? `Bridge directory is writable: ${directory}`
        : `Bridge directory can be created under writable parent: ${writableCandidate}`,
      details: { directory },
    };
  } catch {
    return {
      name: "bridgeDirectory",
      status: "fail",
      message: `Bridge directory is not writable: ${directory}`,
      details: { directory },
    };
  }
}

function allowedRoots(
  dependencies: DoctorDependencies,
): { roots: string[]; configured: boolean } {
  const configured = dependencies.env.AE_MCP_ALLOWED_ROOTS;
  const pathModule = pathApi(dependencies.platform);
  const separator = dependencies.platform === "win32" ? ";" : ":";
  if (configured) {
    return {
      roots: configured
        .split(separator)
        .filter(Boolean)
        .map((root) => pathModule.resolve(root)),
      configured: true,
    };
  }
  return {
    roots: [
      pathModule.join(dependencies.homeDirectory, "Documents"),
      pathModule.join(dependencies.homeDirectory, "Movies"),
    ],
    configured: false,
  };
}

export function createDoctorReport(
  options: DoctorOptions = {},
  dependencies: DoctorDependencies = defaultDependencies,
): DoctorReport {
  const pathModule = pathApi(dependencies.platform);
  const rootDirectory = options.rootDirectory ?? defaultRootDirectory();
  const majorVersion = Number.parseInt(
    dependencies.nodeVersion.replace(/^v/, "").split(".")[0] ?? "0",
    10,
  );
  const checks: DoctorCheck[] = [
    majorVersion >= 20
      ? {
          name: "node",
          status: "pass",
          message: `Node ${dependencies.nodeVersion} satisfies >=20`,
        }
      : {
          name: "node",
          status: "fail",
          message: `Node ${dependencies.nodeVersion} is unsupported; use Node >=20`,
        },
    buildCheck(
      "serverBuild",
      pathModule.join(rootDirectory, "build", "index.js"),
      dependencies,
    ),
    buildCheck(
      "panelBuild",
      pathModule.join(
        rootDirectory,
        "build",
        "scripts",
        "mcp-bridge-max.jsx",
      ),
      dependencies,
    ),
  ];

  const bridgeDirectory =
    dependencies.env.AE_MCP_BRIDGE_DIR ??
    pathModule.join(dependencies.homeDirectory, "Documents", "ae-mcp-bridge");
  checks.push(bridgeDirectoryCheck(bridgeDirectory, dependencies));

  const installations = findAfterEffectsInstallations(
    dependencies.platform,
    dependencies.existsSync,
  );
  checks.push(
    installations.length > 0
      ? {
          name: "afterEffects",
          status: "pass",
          message: `Detected ${installations.length} After Effects installation(s)`,
          details: installations,
        }
      : {
          name: "afterEffects",
          status: "warn",
          message: "No standard After Effects installation was detected",
        },
  );

  const unsafeScript = dependencies.env.AE_MCP_ALLOW_UNSAFE_SCRIPT === "1";
  checks.push({
    name: "unsafeScript",
    status: unsafeScript ? "warn" : "pass",
    message: unsafeScript
      ? "Raw script execution is enabled"
      : "Raw script execution is disabled (recommended default)",
  });

  const rootState = allowedRoots(dependencies);
  const missingRoots = rootState.roots.filter(
    (root) => !dependencies.existsSync(root),
  );
  checks.push({
    name: "allowedRoots",
    status: missingRoots.length === 0 ? "pass" : "warn",
    message: rootState.configured
      ? "Using AE_MCP_ALLOWED_ROOTS"
      : "Using default Documents and Movies roots",
    details: { roots: rootState.roots, missingRoots },
  });

  return {
    ok: checks.every((check) => check.status !== "fail"),
    checks,
  };
}

export function renderDoctorReport(report: DoctorReport, json: boolean): string {
  if (json) return JSON.stringify(report, null, 2);
  const lines = ["After Effects MCP Max doctor", ""];
  for (const check of report.checks) {
    lines.push(`[${check.status.toUpperCase()}] ${check.name}: ${check.message}`);
    if (check.details !== undefined) {
      lines.push(`  ${JSON.stringify(check.details)}`);
    }
  }
  lines.push("", report.ok ? "Result: ready" : "Result: action required");
  return lines.join("\n");
}

export function runDoctorCli(
  argv: string[],
  write: (message: string) => void = console.log,
): number {
  const unknown = argv.filter((argument) => argument !== "--json");
  if (unknown.length > 0) {
    write(`Unknown doctor argument: ${unknown[0]}`);
    return 1;
  }
  const report = createDoctorReport();
  write(renderDoctorReport(report, argv.includes("--json")));
  return report.ok ? 0 : 1;
}
