import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

interface PackageManifest {
  name: string;
  version: string;
  engines?: { node?: string };
  files?: string[];
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const manifest = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as PackageManifest;

test("release package has the Max identity and supported runtime", () => {
  assert.equal(manifest.name, "after-effects-mcp-max");
  assert.equal(manifest.version, "2.0.0");
  assert.equal(manifest.engines?.node, ">=20");
  assert.ok(manifest.files?.includes("build"));
  assert.ok(manifest.files?.includes("docs/INSTALL-KO.md"));
  assert.ok(manifest.files?.includes("docs/VERIFICATION.md"));
  assert.equal(manifest.files?.includes("docs"), false);
});

test("published CLI scripts run prebuilt artifacts without development tooling", () => {
  assert.equal(manifest.scripts?.["install-bridge"], "node build/install-bridge.js");
  assert.equal(manifest.scripts?.doctor, "node build/doctor.js");
  assert.equal(manifest.scripts?.postinstall, undefined);
});

test("release has no unused network dependency", () => {
  assert.equal(manifest.dependencies?.["node-fetch"], undefined);
});

test("development build avoids the deprecated copyfiles dependency chain", () => {
  assert.equal(manifest.devDependencies?.copyfiles, undefined);
  assert.match(
    manifest.scripts?.build ?? "",
    /node scripts\/copy-build-scripts\.mjs/,
  );
});
