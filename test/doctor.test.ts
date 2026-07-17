import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  createDoctorReport,
  renderDoctorReport,
} from "../src/doctor.js";

test("doctor reports runtime, builds, bridge, After Effects, and safety state", () => {
  const existing = new Set([
    "/repo/build/index.js",
    "/repo/build/scripts/mcp-bridge-max.jsx",
    "/home/tester/Documents/ae-mcp-bridge",
    "/home/tester/Documents",
    "/home/tester/Movies",
    "/Applications/Adobe After Effects 2026",
  ]);
  const report = createDoctorReport(
    { rootDirectory: "/repo" },
    {
      platform: "darwin",
      nodeVersion: "v22.14.0",
      homeDirectory: "/home/tester",
      env: {},
      existsSync: (candidate) => existing.has(candidate),
      accessSync: () => undefined,
    },
  );

  assert.equal(report.ok, true);
  assert.deepEqual(
    report.checks.map((check) => check.name),
    [
      "node",
      "serverBuild",
      "panelBuild",
      "bridgeDirectory",
      "afterEffects",
      "unsafeScript",
      "allowedRoots",
    ],
  );
  assert.equal(report.checks.find((check) => check.name === "node")?.status, "pass");
  assert.equal(
    report.checks.find((check) => check.name === "unsafeScript")?.status,
    "pass",
  );
});

test("doctor flags an old Node runtime and missing build artifacts", () => {
  const report = createDoctorReport(
    { rootDirectory: "/repo" },
    {
      platform: "linux",
      nodeVersion: "v18.20.0",
      homeDirectory: "/home/tester",
      env: { AE_MCP_ALLOW_UNSAFE_SCRIPT: "1" },
      existsSync: () => false,
      accessSync: () => {
        throw new Error("not writable");
      },
    },
  );

  assert.equal(report.ok, false);
  assert.equal(report.checks.find((check) => check.name === "node")?.status, "fail");
  assert.equal(
    report.checks.find((check) => check.name === "serverBuild")?.status,
    "fail",
  );
  assert.equal(
    report.checks.find((check) => check.name === "unsafeScript")?.status,
    "warn",
  );
});

test("doctor JSON output is machine-readable", () => {
  const report = createDoctorReport(
    { rootDirectory: "/repo" },
    {
      platform: "linux",
      nodeVersion: "v22.0.0",
      homeDirectory: "/home/tester",
      env: { AE_MCP_ALLOWED_ROOTS: "/media:/renders" },
      existsSync: () => true,
      accessSync: () => undefined,
    },
  );

  assert.deepEqual(JSON.parse(renderDoctorReport(report, true)), report);
  assert.match(renderDoctorReport(report, false), /After Effects MCP Max doctor/);
  assert.match(renderDoctorReport(report, false), /allowedRoots/);
});

test("doctor implementation is read-only", () => {
  const source = readFileSync(new URL("../src/doctor.ts", import.meta.url), "utf8");
  assert.doesNotMatch(
    source,
    /writeFile|copyFile|mkdir|rename|unlink|rmSync|child_process|\bexec\b|\bspawn\b/,
  );
});
