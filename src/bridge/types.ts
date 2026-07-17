export type BridgeStatus =
  | "pending"
  | "running"
  | "completed"
  | "success"
  | "error"
  | "cancelled";

export interface BridgeRequest {
  protocolVersion: 2;
  requestId: string;
  command: string;
  args: Record<string, unknown>;
  issuedAt: string;
  status: "pending";
}

export interface BridgeError {
  message: string;
  line?: number;
  fileName?: string;
  details?: unknown;
}

export interface BridgeResult<T = unknown> {
  protocolVersion: 2;
  requestId: string;
  command: string;
  status: "success" | "error";
  startedAt?: string;
  completedAt: string;
  data?: T;
  error?: BridgeError;
}

export function isBridgeResult(value: unknown): value is BridgeResult {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    candidate.protocolVersion === 2 &&
    typeof candidate.requestId === "string" &&
    typeof candidate.command === "string" &&
    (candidate.status === "success" || candidate.status === "error") &&
    typeof candidate.completedAt === "string"
  );
}
