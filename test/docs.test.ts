import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { DOMAIN_OPERATIONS } from "../src/tools/catalog.js";
import { DOMAIN_TOOL_NAMES } from "../src/tools/register.js";

const repositoryRoot = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);

function read(relativePath: string): string {
  return readFileSync(path.join(repositoryRoot, relativePath), "utf8");
}

test("API documentation covers every domain operation and environment variable", () => {
  const api = read("docs/API.md");
  for (const tool of DOMAIN_TOOL_NAMES) {
    assert.match(api, new RegExp(`\\b${tool}\\b`), tool);
  }
  for (const [domain, operations] of Object.entries(DOMAIN_OPERATIONS)) {
    for (const operation of Object.keys(operations)) {
      assert.match(api, new RegExp(`${domain}\\.${operation}\\b`), `${domain}.${operation}`);
    }
  }
  for (const variable of [
    "AE_MCP_BRIDGE_DIR",
    "AE_MCP_ALLOWED_ROOTS",
    "AE_MCP_ALLOW_UNSAFE_SCRIPT",
    "AE_MCP_MAX_IMAGE_BYTES",
  ]) {
    assert.match(api, new RegExp(variable), variable);
  }
});

test("Korean and English installation guides contain the complete command flow", () => {
  for (const guide of ["docs/INSTALL-KO.md", "docs/INSTALL.md"]) {
    const source = read(guide);
    for (const command of [
      "npm ci",
      "npm run build",
      "npm run install-bridge -- --dry-run",
      "npm run doctor",
    ]) {
      assert.match(source, new RegExp(command.replaceAll(" ", "\\s+")), `${guide}: ${command}`);
    }
    assert.match(source, /mcp-bridge-max\.jsx/);
    assert.match(source, /AfterEffectsMCPMax/);
  }
  assert.match(read("docs/INSTALL-KO.md"), /[가-힣]/);
});

test("migration documents side-by-side setup and rollback", () => {
  const migration = read("docs/MIGRATION.md");
  assert.match(migration, /AfterEffectsMCP\b/);
  assert.match(migration, /AfterEffectsMCPMax\b/);
  assert.match(migration, /rollback/i);
  assert.match(migration, /mcp-bridge-auto\.jsx/);
  assert.match(migration, /mcp-bridge-max\.jsx/);
});

test("configuration examples are generic and contain no local user path", () => {
  for (const file of [
    ".mcp.json.example",
    ".codex/config.toml.example",
    "README.md",
    "docs/INSTALL-KO.md",
    "docs/INSTALL.md",
  ]) {
    const source = read(file);
    assert.doesNotMatch(source, /\/Users\/keemjueon|C:\\Users\\keemjueon/i, file);
  }
});

test("required documentation set exists and local Markdown links resolve", () => {
  const files = [
    "README.md",
    "CHANGELOG.md",
    "THIRD_PARTY_NOTICES.md",
    "docs/INSTALL-KO.md",
    "docs/INSTALL.md",
    "docs/API.md",
    "docs/MIGRATION.md",
    "docs/BRANCHES.md",
    "docs/TROUBLESHOOTING.md",
    "docs/VERIFICATION.md",
  ];
  for (const file of files) {
    assert.equal(existsSync(path.join(repositoryRoot, file)), true, file);
    const source = read(file);
    const links = source.matchAll(/\[[^\]]+\]\(([^)]+\.md)(?:#[^)]+)?\)/g);
    for (const link of links) {
      const target = path.resolve(path.dirname(path.join(repositoryRoot, file)), link[1]);
      assert.equal(existsSync(target), true, `${file} -> ${link[1]}`);
    }
  }
});
