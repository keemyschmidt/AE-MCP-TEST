import os from "node:os";
import path from "node:path";

import {
  DOMAIN_OPERATIONS,
  type DomainName,
  type OperationDefinition,
} from "./catalog.js";

export const UNSAFE_CONFIRMATION =
  "I_UNDERSTAND_THIS_RUNS_IN_AFTER_EFFECTS";

export interface DomainRequest {
  operation: string;
  input?: Record<string, unknown>;
  timeoutMs?: number;
  dryRun?: boolean;
}

export interface ValidationEnvironment {
  allowUnsafeScript?: boolean;
  allowedRoots?: readonly string[];
  homeDirectory?: string;
}

export interface ValidatedDomainRequest {
  bridgeCommand: string | null;
  input: Record<string, unknown>;
  timeoutMs: number;
  destructive: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function defaultEnvironment(): Required<ValidationEnvironment> {
  const homeDirectory = os.homedir();
  const configuredRoots = process.env.AE_MCP_ALLOWED_ROOTS;
  return {
    allowUnsafeScript: process.env.AE_MCP_ALLOW_UNSAFE_SCRIPT === "1",
    homeDirectory,
    allowedRoots: configuredRoots
      ? configuredRoots
          .split(path.delimiter)
          .filter(Boolean)
          .map((root) => path.resolve(root))
      : [
          path.join(homeDirectory, "Documents"),
          path.join(homeDirectory, "Movies"),
        ],
  };
}

function resolveEnvironment(
  environment: ValidationEnvironment,
): Required<ValidationEnvironment> {
  const defaults = defaultEnvironment();
  return {
    allowUnsafeScript:
      environment.allowUnsafeScript ?? defaults.allowUnsafeScript,
    homeDirectory: environment.homeDirectory ?? defaults.homeDirectory,
    allowedRoots: (environment.allowedRoots ?? defaults.allowedRoots).map((root) =>
      path.resolve(root),
    ),
  };
}

function isWithinRoot(candidate: string, root: string): boolean {
  const relative = path.relative(root, candidate);
  return (
    relative === "" ||
    (relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative))
  );
}

function validatePath(
  value: unknown,
  field: string,
  allowedRoots: readonly string[],
): string {
  if (typeof value !== "string") {
    throw new Error(`input.${field} must be a string path`);
  }
  if (value.includes("\0")) {
    throw new Error(`input.${field} contains a NUL byte`);
  }
  if (!path.isAbsolute(value)) {
    throw new Error(`input.${field} must be absolute`);
  }

  const resolved = path.resolve(value);
  if (!allowedRoots.some((root) => isWithinRoot(resolved, root))) {
    throw new Error(`input.${field} is outside AE_MCP_ALLOWED_ROOTS`);
  }
  return resolved;
}

function findOperation(
  domain: DomainName,
  operationName: string,
): OperationDefinition {
  const operations = DOMAIN_OPERATIONS[domain] as Record<
    string,
    OperationDefinition
  >;
  const definition = operations[operationName];
  if (!definition) {
    throw new Error(`Unknown ${domain} operation: ${operationName}`);
  }
  return definition;
}

function validateRequired(
  domain: DomainName,
  operationName: string,
  definition: OperationDefinition,
  input: Record<string, unknown>,
): void {
  for (const field of definition.required) {
    const value = input[field];
    if (
      value === undefined ||
      value === null ||
      (typeof value === "string" && value.trim() === "")
    ) {
      throw new Error(`${domain}.${operationName} requires input.${field}`);
    }
  }
}

function validateBatch(
  input: Record<string, unknown>,
  environment: Required<ValidationEnvironment>,
): Record<string, unknown> {
  if (!Array.isArray(input.operations) || input.operations.length === 0) {
    throw new Error("batch.run requires a non-empty input.operations array");
  }
  if (input.operations.length > 100) {
    throw new Error("batch.run accepts at most 100 operations");
  }

  const operations = input.operations.map((entry, index) => {
    if (!isRecord(entry)) {
      throw new Error(`batch.run input.operations[${index}] must be an object`);
    }
    if (entry.domain === "batch") {
      throw new Error("Nested batch.run is not allowed");
    }
    if (typeof entry.domain !== "string" || !(entry.domain in DOMAIN_OPERATIONS)) {
      throw new Error(`Unknown batch domain at input.operations[${index}]`);
    }
    if (typeof entry.operation !== "string") {
      throw new Error(`Missing operation at input.operations[${index}]`);
    }

    const nested = validateDomainRequest(
      entry.domain as DomainName,
      {
        operation: entry.operation,
        input: isRecord(entry.input) ? entry.input : {},
        dryRun: entry.dryRun === true,
      },
      environment,
    );
    if (!nested.bridgeCommand) {
      throw new Error("Local health operations cannot run inside batch.run");
    }
    return { command: nested.bridgeCommand, input: nested.input };
  });

  return {
    ...input,
    operations,
    stopOnError: input.stopOnError !== false,
  };
}

export function validateDomainRequest(
  domain: DomainName,
  request: DomainRequest,
  environment: ValidationEnvironment = {},
): ValidatedDomainRequest {
  const resolvedEnvironment = resolveEnvironment(environment);
  const definition = findOperation(domain, request.operation);
  let input = request.input ?? {};
  if (!isRecord(input)) {
    throw new Error(`${domain}.${request.operation} input must be an object`);
  }
  input = { ...input };

  validateRequired(domain, request.operation, definition, input);

  for (const field of definition.pathFields) {
    if (input[field] !== undefined) {
      input[field] = validatePath(
        input[field],
        field,
        resolvedEnvironment.allowedRoots,
      );
    }
  }

  if (domain === "script" && request.operation === "execute") {
    if (!resolvedEnvironment.allowUnsafeScript) {
      throw new Error(
        "Raw script execution is disabled; set AE_MCP_ALLOW_UNSAFE_SCRIPT=1 to opt in",
      );
    }
    if (input.confirmation !== UNSAFE_CONFIRMATION) {
      throw new Error("Raw script execution requires the exact confirmation phrase");
    }
  }

  if (domain === "batch" && request.operation === "run") {
    input = validateBatch(input, resolvedEnvironment);
  }

  if (request.dryRun === true && definition.destructive) {
    input.dryRun = true;
  }

  const timeoutMs = Math.min(
    Math.max(Math.trunc(request.timeoutMs ?? 15_000), 250),
    120_000,
  );

  return {
    bridgeCommand: definition.bridgeCommand,
    input,
    timeoutMs,
    destructive: definition.destructive,
  };
}
