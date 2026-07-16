# After Effects MCP Max Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publish a branch-separated, tested After Effects MCP Max server with correlated file transport, compact domain tools, an expanded ExtendScript bridge, safe installers, and complete migration documentation.

**Architecture:** Keep Dakkshin's upstream history on `main`, then stack transport, tool-surface, installation, and release branches. A TypeScript file transport exchanges protocol-v2 envelopes with a separately named ScriptUI panel. Domain tools resolve through one operation catalogue so the MCP surface stays compact while the bridge supports broad project, asset, composition, layer, animation, effect, marker, render, batch, and gated-script operations.

**Tech Stack:** Node.js 20+, TypeScript 5, esbuild, Node built-in test runner, MCP TypeScript SDK, Zod, Adobe ExtendScript/ScriptUI, Git worktrees.

## Global Constraints

- Preserve `Dakkshin/after-effects-mcp@88d5fbf` and its MIT notice in history.
- Never alter the currently installed `AfterEffectsMCP` server or `mcp-bridge-auto.jsx` panel during implementation.
- Use protocol version `2` and exact `requestId` matching for synchronous results.
- Default bridge directory is `~/Documents/ae-mcp-bridge`; honor `AE_MCP_BRIDGE_DIR`.
- Register raw script execution but reject it unless `AE_MCP_ALLOW_UNSAFE_SCRIPT=1` and the exact confirmation phrase is supplied.
- Do not add telemetry, auto-update, automatic privilege elevation, or runtime network access.
- Keep the default MCP surface to thirteen domain tools plus four migration tools.
- Run new behavior through a failing test before production implementation.
- Use the ChatGPT-bundled Node/npm runtime on this Mac; do not install a global runtime.

---

### Task 1: Add a repeatable test and typecheck harness

**Branch:** `agent/transport-v2`

**Files:**
- Modify: `package.json`
- Modify: `.gitignore`
- Create: `test/smoke.test.ts`

**Interfaces:**
- Consumes: existing esbuild and TypeScript dependencies.
- Produces: `npm test`, `npm run typecheck`, and ignored `build-tests/` output.

- [ ] **Step 1: Write the smoke test before adding the test script**

```ts
import assert from "node:assert/strict";
import test from "node:test";

test("test harness executes bundled TypeScript", () => {
  assert.equal(2 + 2, 4);
});
```

- [ ] **Step 2: Verify the test command is missing**

Run: `npm test`  
Expected: non-zero exit with `Missing script: "test"`.

- [ ] **Step 3: Add exact build, test, and typecheck scripts**

```json
{
  "scripts": {
    "build": "esbuild src/index.ts --bundle --platform=node --format=esm --outfile=build/index.js --packages=external && copyfiles -u 1 \"src/scripts/**/*\" build",
    "build:test": "esbuild test/*.test.ts --bundle --platform=node --format=esm --outdir=build-tests",
    "test": "npm run build:test && node --test build-tests/*.test.js",
    "typecheck": "tsc --noEmit",
    "check": "npm run typecheck && npm test && npm run build"
  }
}
```

Append `build-tests/` to `.gitignore`.

- [ ] **Step 4: Verify the harness**

Run: `npm test`  
Expected: one test, one pass, zero failures.

- [ ] **Step 5: Commit**

```bash
git add .gitignore package.json test/smoke.test.ts
git commit -m "test: add TypeScript verification harness"
```

### Task 2: Define and implement protocol-v2 file transport

**Branch:** `agent/transport-v2`

**Files:**
- Create: `src/bridge/types.ts`
- Create: `src/bridge/paths.ts`
- Create: `src/bridge/file-transport.ts`
- Create: `test/file-transport.test.ts`

**Interfaces:**
- Produces: `BridgeRequest`, `BridgeResult`, `BridgePaths`, and `FileBridgeTransport`.
- `FileBridgeTransport.execute(command, args, options)` returns a matched `BridgeResult`.
- `FileBridgeTransport.queue(command, args)` returns the queued `BridgeRequest`.
- `FileBridgeTransport.readLatest()` returns unknown legacy JSON or a V2 result.

- [ ] **Step 1: Write failing tests for request creation and atomic queueing**

```ts
test("queue writes a protocol-v2 request with a unique request id", async () => {
  const transport = new FileBridgeTransport({ directory: tempDir });
  const first = transport.queue("project.info", {});
  const second = transport.queue("project.info", {});
  assert.equal(first.protocolVersion, 2);
  assert.equal(first.status, "pending");
  assert.notEqual(first.requestId, second.requestId);
  assert.deepEqual(JSON.parse(readFileSync(join(tempDir, "ae_command.json"), "utf8")), second);
  assert.equal(readdirSync(tempDir).some(name => name.endsWith(".tmp")), false);
});
```

Run: `npm test`  
Expected: compile failure because `FileBridgeTransport` does not exist.

- [ ] **Step 2: Implement erasable transport types and path resolution**

```ts
export type BridgeStatus = "pending" | "running" | "success" | "error";

export interface BridgeRequest {
  protocolVersion: 2;
  requestId: string;
  command: string;
  args: Record<string, unknown>;
  issuedAt: string;
  status: "pending";
}

export interface BridgeResult<T = unknown> {
  protocolVersion: 2;
  requestId: string;
  command: string;
  status: "success" | "error";
  startedAt?: string;
  completedAt: string;
  data?: T;
  error?: { message: string; line?: number; fileName?: string };
}
```

`resolveBridgePaths(directory?)` must return `directory`, `commandFile`, and
`resultFile`, using `AE_MCP_BRIDGE_DIR` before the Documents default.

- [ ] **Step 3: Implement queue with same-directory temporary rename**

`atomicWriteJson(file, value)` writes `${file}.${process.pid}.${randomUUID()}.tmp`
with mode `0o600`, then calls `renameSync(temp, file)`. A failed rename removes
the temporary file and rethrows.

- [ ] **Step 4: Verify queue tests pass**

Run: `npm test`  
Expected: queue tests and smoke test pass.

- [ ] **Step 5: Write failing tests for exact correlation, timeout, and legacy results**

Tests must prove:

```ts
await assert.rejects(
  () => transport.waitForResult("wanted", { timeoutMs: 60, pollMs: 5 }),
  /Timed out waiting for request wanted/
);
```

A result with `requestId: "other"` must not satisfy `"wanted"`; a later result
with `"wanted"` must. `readLatest()` must still return an upstream-style object
containing `_commandExecuted` without upgrading it to protocol V2.

- [ ] **Step 6: Implement `waitForResult`, `execute`, and `readLatest`**

`waitForResult` repeatedly parses the result file, ignores partial JSON and
nonmatching IDs, returns a matching V2 envelope, and throws a timeout error with
the request ID. `execute` queues then waits using the generated request ID.

- [ ] **Step 7: Verify transport tests and typecheck**

Run: `npm run typecheck`  
Expected: exit `0`.

Run: `npm test`  
Expected: all transport and smoke tests pass.

- [ ] **Step 8: Commit**

```bash
git add src/bridge test/file-transport.test.ts
git commit -m "feat: add correlated atomic bridge transport"
```

### Task 3: Upgrade the legacy server and panel to protocol V2

**Branch:** `agent/transport-v2`

**Files:**
- Create: `src/legacy-server.ts`
- Replace: `src/index.ts`
- Modify: `src/scripts/mcp-bridge-auto.jsx`
- Create: `test/bridge-protocol.test.ts`

**Interfaces:**
- `createLegacyServer(transport)` returns the migration-compatible MCP server.
- Every server handler queues through `FileBridgeTransport`.
- The panel result repeats the incoming request ID and protocol version.

- [ ] **Step 1: Write failing static bridge tests**

Read `src/scripts/mcp-bridge-auto.jsx` as text and assert it contains
`requestId`, `protocolVersion`, `writeResultAtomically`, and does not list
`"test-animation"` in the allowed command array.

Run: `npm test`  
Expected: bridge protocol assertions fail.

- [ ] **Step 2: Move MCP registration to `createLegacyServer`**

Replace direct file functions with one injected `FileBridgeTransport`. Keep the
existing tools but map `test-animation` to no command and remove its direct temp
script generator. Direct tools call `execute`; queue-only `run-script` calls
`queue`. `src/index.ts` only creates the transport/server and connects stdio.

- [ ] **Step 3: Add V2 result envelopes to the panel**

`checkForCommands` passes the full request to `executeCommand`. The result writer
uses:

```js
var envelope = {
    protocolVersion: commandData.protocolVersion || 1,
    requestId: commandData.requestId || "legacy",
    command: commandData.command,
    status: operationFailed ? "error" : "success",
    startedAt: startedAt,
    completedAt: new Date().toISOString(),
    data: operationFailed ? undefined : parsedResult,
    error: operationFailed ? parsedError : undefined
};
```

`writeResultAtomically` writes `ae_mcp_result.json.tmp` and renames it after
removing a previous destination when ExtendScript requires that sequence.

- [ ] **Step 4: Verify static tests, typecheck, and build**

Run: `npm run check`  
Expected: zero test failures, typecheck exit `0`, build exit `0`.

- [ ] **Step 5: Commit**

```bash
git add src/index.ts src/legacy-server.ts src/scripts/mcp-bridge-auto.jsx test/bridge-protocol.test.ts
git commit -m "feat: correlate bridge requests and results"
```

### Task 4: Add the authoritative operation catalogue and safety validation

**Branch:** `agent/max-tool-surface`

**Files:**
- Create: `src/tools/catalog.ts`
- Create: `src/tools/validation.ts`
- Create: `src/tools/register.ts`
- Create: `test/tool-catalog.test.ts`
- Create: `test/tool-validation.test.ts`

**Interfaces:**
- `DOMAIN_OPERATIONS` contains every domain operation and command name.
- `validateDomainRequest(domain, request, env)` returns normalized command args.
- `registerDomainTools(server, transport, env)` adds thirteen domain tools.

- [ ] **Step 1: Write failing catalogue completeness tests**

Assert the exact domains from the design exist, command names are globally
unique, and each operation declares `required`, `pathFields`, `destructive`, and
`bridgeCommand` metadata.

- [ ] **Step 2: Implement frozen catalogue metadata**

Use plain `as const` objects, not TypeScript enums. Each bridge command follows
`domain.operation`, except health operations implemented locally.

- [ ] **Step 3: Write failing validation tests**

Cover unknown operations, missing required keys, relative paths, NUL bytes,
paths outside `AE_MCP_ALLOWED_ROOTS`, exact unsafe confirmation, unsafe env off,
and `dryRun` propagation for destructive operations.

- [ ] **Step 4: Implement validation and unsafe gate**

Path checks use `path.resolve`, `path.relative`, and `path.isAbsolute`; a path is
inside a root only when its relative value is neither `..` nor starts with
`..${path.sep}` and is not absolute. Default allowed roots are the user's
Documents and Movies directories.

- [ ] **Step 5: Write failing tool-registration tests with a recording transport**

The recording transport is a test-only object implementing `queue`, `execute`,
and `readLatest`. Assert `ae_project` operation `info` calls
`project.info`, health capabilities do not touch the bridge, and render-frame
success emits an image only when the returned file is a readable PNG.

- [ ] **Step 6: Implement domain registration and four migration tools**

All non-health tools wait for a correlated result. `ae_script` always validates
the two safety gates. Register `run-script`, `get-results`, `get-help`, and
`create-composition` as migration tools without the old duplicate effect names.

- [ ] **Step 7: Verify and commit**

Run: `npm run check`  
Expected: all tests, typecheck, and build pass.

```bash
git add src/tools test/tool-catalog.test.ts test/tool-validation.test.ts
git commit -m "feat: register compact maximum-capability tools"
```

### Task 5: Build the Max ScriptUI panel and core resolvers

**Branch:** `agent/max-tool-surface`

**Files:**
- Create: `src/scripts/mcp-bridge-max.jsx`
- Create: `test/max-bridge-static.test.ts`

**Interfaces:**
- `dispatchMaxCommand(command, args)` returns JSON-compatible data or throws.
- `resolveComp`, `resolveLayer`, and `resolveProperty` accept ID/name/index/path
  references shared by all domain handlers.
- `writeResultAtomically` emits the exact protocol-v2 result contract.

- [ ] **Step 1: Write failing source-contract tests**

For every nonlocal `bridgeCommand` in `DOMAIN_OPERATIONS`, assert the Max panel
contains that command string. Assert the panel contains no `Socket`, `system.callSystem`,
telemetry URL, or automatic elevation command.

- [ ] **Step 2: Create the Max panel shell and V2 polling loop**

Use a uniquely titled floating panel `After Effects MCP Max`. Poll every 500 ms,
claim only `pending` requests, update status to `running`, execute once per
request ID, and atomically write success/error envelopes. Cache the last handled
request ID so a completed request is never replayed.

- [ ] **Step 3: Implement core resolvers and serializers**

`resolveComp` supports `compId`, `compName`, `compIndex`, then active comp.
`resolveLayer` supports `layerId`, `layerName`, then `layerIndex`.
`resolveProperty` traverses a `propertyPath` array using numeric index, display
name, or match name. Serialization limits property-tree recursion with
`maxDepth` clamped to `1..6` and array lengths to 2,000 entries.

- [ ] **Step 4: Add health and dry-run dispatch behavior**

`health.ping` returns app version, project name, active composition, panel
version, and protocol version. Destructive handlers call `dryRunResult` before
mutation and return resolved target metadata.

- [ ] **Step 5: Verify source contract**

Run: `npm test`  
Expected: tests still fail only for domain command handlers not yet added.

### Task 6: Implement all Max bridge domains

**Branch:** `agent/max-tool-surface`

**Files:**
- Modify: `src/scripts/mcp-bridge-max.jsx`
- Modify: `test/max-bridge-static.test.ts`

**Interfaces:**
- Consumes: exact command names from `DOMAIN_OPERATIONS`.
- Produces: one implemented dispatcher branch per catalogued bridge command.

- [ ] **Step 1: Implement project, assets, and composition operations**

Use After Effects scripting APIs directly:

- Project: `app.newProject`, `app.open`, `project.save`, `project.close`.
- Assets: `ImportOptions`, `project.importFile`, `items.addFolder`,
  `FootageItem.replace`, `setProxy`, and `setProxyToNone`.
- Compositions: `items.addComp`, scalar property assignment, `duplicate`,
  `remove`, `openInViewer`, and `layers.precompose`.

Every list/get operation returns stable IDs, names, indices, and type metadata.

- [ ] **Step 2: Implement layer and generic property operations**

Layer creation handles `text`, `shape`, `solid`, `null`, `adjustment`, `camera`,
`light`, `footage`, `audio`, and `composition`. Reorder uses `moveBefore`,
`moveAfter`, `moveToBeginning`, or `moveToEnd`. Parenting and track matte changes
resolve both layers before mutation. Property set/get/tree use the shared path
resolver and `setValue` only when `canSetExpression`/property value rules allow.

- [ ] **Step 3: Implement animation operations**

Use `setValueAtTime`, `removeKey`, interpolation enums, `KeyframeEase`, temporal
ease setters, spatial tangent setters, expression assignment, and
`timeRemapEnabled`. Batch keyframes validate monotonic finite times before any
mutation. Copy preserves time offset, value, interpolation, temporal ease, and
spatial tangents when the property supports them.

- [ ] **Step 4: Implement effects, masks, and markers**

Effects use `ADBE Effect Parade`, `addProperty`, `remove`, `moveTo`, parameter
resolution, keyframing, and `layer.applyPreset`. Masks use `ADBE Mask Parade`
and `ADBE Mask Atom`; path data constructs a `Shape`. Markers use comp or layer
marker properties and `MarkerValue`, preserving comment, chapter, cue point,
duration, label, and protected-region fields when supplied.

- [ ] **Step 5: Implement render, batch, and raw script operations**

Render queue operations use `renderQueue.items.add`, item iteration/removal,
`render`, `pauseRendering`, and `stopRendering` where available. Frame rendering
requires an absolute `.png` path and calls `comp.saveFrameToPng(time, file)`.
Batch wraps nested dispatches in `app.beginUndoGroup`/`app.endUndoGroup` and
forbids `batch.run` recursion. Raw script executes `eval(args.script)` only after
the Node-side safety gate and returns a serialized result.

- [ ] **Step 6: Make the source-contract test green**

Run: `npm test`  
Expected: every catalogued bridge command is present; zero test failures.

- [ ] **Step 7: Verify full branch and commit**

Run: `npm run check`  
Expected: typecheck, tests, and build all exit `0`.

```bash
git add src/scripts/mcp-bridge-max.jsx test/max-bridge-static.test.ts
git commit -m "feat: add expanded After Effects Max bridge"
```

### Task 7: Add a safe installer and doctor command

**Branch:** `agent/install-docs`

**Files:**
- Create: `src/install/paths.ts`
- Create: `src/install/cli.ts`
- Create: `src/doctor.ts`
- Modify: `package.json`
- Create: `test/install.test.ts`
- Create: `test/doctor.test.ts`

**Interfaces:**
- `findAfterEffectsInstallations(platform, exists)` returns versioned candidates.
- `resolveInstallTarget(options)` honors explicit target before auto-detection.
- Installer supports `--dry-run`, `--target`, and `--version`.
- Doctor prints JSON when `--json` is provided and never mutates state.

- [ ] **Step 1: Write failing installer tests**

Verify macOS and Windows candidates, newest-version selection, explicit target,
missing source failure, dry-run no-copy behavior, and absence of `sudo`,
`RunAs`, or shell interpolation in installer source.

- [ ] **Step 2: Implement paths and installer CLI**

Use only `fs.copyFileSync` after validating source/destination. If permission is
denied, print source, destination, and a quoted manual copy command, then exit
non-zero. Never call `exec`, `execSync`, or spawn an elevation process.

- [ ] **Step 3: Write failing doctor tests**

Inject file existence and environment values. Assert checks for Node version,
built server, built Max panel, bridge directory writability, detected After
Effects installations, unsafe-script state, and allowed roots.

- [ ] **Step 4: Implement doctor and build scripts**

Build `src/install/cli.ts` to `build/install-bridge.js` and `src/doctor.ts` to
`build/doctor.js`. Package scripts invoke those built files after `npm run build`.

- [ ] **Step 5: Verify and commit**

Run: `npm run check`  
Expected: all checks pass and both CLIs exist in `build/`.

```bash
git add package.json package-lock.json src/install src/doctor.ts test/install.test.ts test/doctor.test.ts
git commit -m "feat: add safe bridge installer and diagnostics"
```

### Task 8: Write installation, migration, API, and attribution documentation

**Branch:** `agent/install-docs`

**Files:**
- Replace: `README.md`
- Create: `docs/INSTALL-KO.md`
- Create: `docs/INSTALL.md`
- Create: `docs/API.md`
- Create: `docs/MIGRATION.md`
- Create: `docs/BRANCHES.md`
- Create: `docs/TROUBLESHOOTING.md`
- Create: `THIRD_PARTY_NOTICES.md`
- Create: `.mcp.json.example`
- Create: `.codex/config.toml.example`
- Create: `CHANGELOG.md`

**Interfaces:**
- Produces copy-paste installation paths for standard Node and bundled Node.
- Documents every domain operation, environment variable, live smoke test, and
  rollback command without machine-specific secrets.

- [ ] **Step 1: Write documentation assertions**

Extend a test to assert all domain tool names and environment variables appear
in `docs/API.md`, Korean and English install guides contain build/install/doctor
commands, migration names both MCP entries, and no checked-in example contains
`/Users/keemjueon`.

- [ ] **Step 2: Verify assertions fail because documents do not exist**

Run: `npm test`  
Expected: missing documentation failures.

- [ ] **Step 3: Write all documents and examples**

The Korean guide is primary. Include After Effects preference and panel steps,
Codex global/project configuration, Claude/Cursor JSON, ChatGPT-bundled runtime
commands, side-by-side migration, live disposable-project tests, update flow,
uninstall, rollback, and exact troubleshooting for timeout/stale results.

- [ ] **Step 4: Verify documentation and links**

Run: `npm test`  
Expected: documentation assertions pass.

Run: `rg -n '/Users/keemjueon|I_UNDERSTAND_THIS_RUNS_IN_AFTER_EFFECTS' README.md docs .mcp.json.example .codex/config.toml.example`  
Expected: no personal path; confirmation phrase appears only in API/safety docs.

- [ ] **Step 5: Commit**

```bash
git add README.md CHANGELOG.md THIRD_PARTY_NOTICES.md docs .mcp.json.example .codex/config.toml.example test
git commit -m "docs: add complete installation and migration guides"
```

### Task 9: Prepare and verify the release branch

**Branch:** `agent/after-effects-mcp-max`

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `docs/VERIFICATION.md`

**Interfaces:**
- Produces: version `2.0.0`, reproducible verification evidence, and a clean
  release branch containing all stacked work.

- [ ] **Step 1: Set package identity and version**

Set package name to `after-effects-mcp-max`, version to `2.0.0`, description to
`Maximum-capability MCP server and safe ScriptUI bridge for Adobe After Effects`,
engines to Node `>=20`, and files to `build`, `README.md`, `LICENSE`,
`THIRD_PARTY_NOTICES.md`, and `docs`.

- [ ] **Step 2: Run fresh release verification**

Run: `npm ci`  
Expected: exit `0`.

Run: `npm run check`  
Expected: typecheck, all tests, and build pass.

Run: `npm pack --dry-run`  
Expected: package includes the server, both panels, installer, doctor, notices,
and documentation; excludes source worktrees and local config.

Run: `npm audit --omit=dev`  
Expected: record the exact production dependency audit result.

Run: `git diff --check main...HEAD`  
Expected: exit `0`.

- [ ] **Step 3: Record evidence without claiming a live AE test**

`docs/VERIFICATION.md` records UTC timestamp, Node/npm versions, test count,
build artifacts, package dry-run summary, audit result, and explicitly marks
live After Effects panel tests as user-run post-install checks.

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json docs/VERIFICATION.md
git commit -m "release: prepare After Effects MCP Max 2.0.0"
```

- [ ] **Step 5: Review complete range**

Review `main...agent/after-effects-mcp-max` against the design. Fix all critical
and important findings, rerun `npm run check`, and commit fixes separately.

- [ ] **Step 6: Push branch stack**

```bash
git push -u origin main
git push -u origin agent/transport-v2
git push -u origin agent/max-tool-surface
git push -u origin agent/install-docs
git push -u origin agent/after-effects-mcp-max
```

Expected: all five branches exist in `keemyschmidt/AE-MCP-TEST` without force
push. If Git credentials are unavailable, preserve all commits/worktrees and
report authentication as the only remaining blocker.
