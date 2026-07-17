import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { installBridge } from "../src/install/cli.js";
import {
  findAfterEffectsInstallations,
  resolveInstallTarget,
} from "../src/install/paths.js";

test("installation discovery returns newest macOS and Windows versions first", () => {
  const mac = findAfterEffectsInstallations("darwin", (candidate) =>
    candidate.endsWith("2024") || candidate.endsWith("2026"),
  );
  const windows = findAfterEffectsInstallations("win32", (candidate) =>
    candidate.endsWith("2025"),
  );

  assert.deepEqual(mac.map((item) => item.version), ["2026", "2024"]);
  assert.equal(
    mac[0].panelsDirectory,
    "/Applications/Adobe After Effects 2026/Scripts/ScriptUI Panels",
  );
  assert.equal(windows[0].version, "2025");
  assert.equal(
    windows[0].panelsDirectory,
    "C:\\Program Files\\Adobe\\Adobe After Effects 2025\\Support Files\\Scripts\\ScriptUI Panels",
  );
});

test("an explicit installer target takes precedence over discovery", () => {
  assert.equal(
    resolveInstallTarget({
      platform: "darwin",
      target: "/custom/ScriptUI Panels",
      version: "2026",
      exists: () => false,
    }),
    "/custom/ScriptUI Panels",
  );
});

test("version selection resolves the requested detected installation", () => {
  const target = resolveInstallTarget({
    platform: "darwin",
    version: "2024",
    exists: (candidate) => candidate.endsWith("2024") || candidate.endsWith("2026"),
  });

  assert.equal(
    target,
    "/Applications/Adobe After Effects 2024/Scripts/ScriptUI Panels",
  );
});

test("installer rejects a missing built Max panel", () => {
  assert.throws(
    () =>
      installBridge(
        {
          source: "/repo/build/scripts/mcp-bridge-max.jsx",
          target: "/target",
          platform: "darwin",
        },
        {
          existsSync: () => false,
          mkdirSync: () => undefined,
          copyFileSync: () => undefined,
        },
      ),
    /Max panel source does not exist/,
  );
});

test("dry-run reports paths without creating or copying anything", () => {
  let mkdirCalls = 0;
  let copyCalls = 0;
  const result = installBridge(
    {
      source: "/repo/build/scripts/mcp-bridge-max.jsx",
      target: "/target/ScriptUI Panels",
      platform: "darwin",
      dryRun: true,
    },
    {
      existsSync: (candidate) => candidate.startsWith("/repo/"),
      mkdirSync: () => {
        mkdirCalls += 1;
      },
      copyFileSync: () => {
        copyCalls += 1;
      },
    },
  );

  assert.equal(result.destination, "/target/ScriptUI Panels/mcp-bridge-max.jsx");
  assert.equal(result.copied, false);
  assert.equal(mkdirCalls, 0);
  assert.equal(copyCalls, 0);
});

test("installer copies only the Max panel after source validation", () => {
  const copies: Array<[string, string]> = [];
  const result = installBridge(
    {
      source: "/repo/build/scripts/mcp-bridge-max.jsx",
      target: "/target/ScriptUI Panels",
      platform: "darwin",
    },
    {
      existsSync: (candidate) => candidate === "/repo/build/scripts/mcp-bridge-max.jsx",
      mkdirSync: () => undefined,
      copyFileSync: (source, destination) => copies.push([source, destination]),
    },
  );

  assert.equal(result.copied, true);
  assert.deepEqual(copies, [
    [
      "/repo/build/scripts/mcp-bridge-max.jsx",
      "/target/ScriptUI Panels/mcp-bridge-max.jsx",
    ],
  ]);
});

test("installer source contains no process execution or automatic elevation", () => {
  const source = readFileSync(
    new URL("../src/install/cli.ts", import.meta.url),
    "utf8",
  );

  assert.doesNotMatch(source, /child_process|execSync|\bexec\b|\bspawn\b/);
  assert.doesNotMatch(source, /\bsudo\b|\bRunAs\b|Start-Process|powershell/i);
});
