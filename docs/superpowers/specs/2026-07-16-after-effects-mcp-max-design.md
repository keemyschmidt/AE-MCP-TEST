# After Effects MCP Max Design

**Date:** 2026-07-16  
**Status:** Approved for implementation  
**Target repository:** `keemyschmidt/AE-MCP-TEST`  
**Upstream baseline:** `Dakkshin/after-effects-mcp@88d5fbf`

## Goal

Build a Git-managed, backward-compatible After Effects MCP server that keeps the
installed Dakkshin integration usable while adding a reliable request protocol,
a compact maximum-capability tool surface, visual frame verification, safer
installation, and complete Codex/Claude/Cursor setup documentation.

## Why a separate implementation

The locally installed source matches the Dakkshin upstream code. Its MCP server
exposes thirteen tools, while the ScriptUI bridge dispatches nineteen commands.
Several README capabilities are only reachable through the generic command
tool, effect tools are duplicated, `test-animation` is accepted by the server
but not dispatched by the bridge, and command/result matching relies on command
name and file freshness rather than a unique request identifier.

The customized implementation therefore lives in the user's repository and is
registered alongside the existing `AfterEffectsMCP` server as
`AfterEffectsMCPMax` until live smoke tests pass. It must never overwrite the
currently working server or panel during development.

## Branch topology

Branches are intentionally stacked so each review has one concern:

```text
main (Dakkshin upstream history + worktree hygiene)
  └─ agent/transport-v2
       └─ agent/max-tool-surface
            └─ agent/install-docs
                 └─ agent/after-effects-mcp-max
```

- `main`: upstream baseline; no custom runtime behavior.
- `agent/transport-v2`: tested file transport, request correlation, atomic
  writes, timeouts, and a bridge V2 envelope.
- `agent/max-tool-surface`: domain tools and matching ExtendScript operations.
- `agent/install-docs`: installer, doctor command, configuration examples, and
  migration/rollback documentation.
- `agent/after-effects-mcp-max`: release metadata, final verification evidence,
  and the complete installable state.

## Architecture

### TypeScript server

The server is split into focused modules:

- `src/bridge/types.ts`: wire envelopes and transport result types.
- `src/bridge/paths.ts`: configurable bridge directory and file locations.
- `src/bridge/file-transport.ts`: queue, wait, atomic write, request matching,
  latest-result access, and transport diagnostics.
- `src/tools/catalog.ts`: authoritative domain/operation catalogue.
- `src/tools/register.ts`: compact MCP tool registration and safety gates.
- `src/server.ts`: resources, prompts, and server construction.
- `src/index.ts`: stdio startup only.

The default bridge directory remains `~/Documents/ae-mcp-bridge`. Tests and
advanced installations can override it with `AE_MCP_BRIDGE_DIR`.

### Bridge V2 wire contract

Every queued request is a JSON object:

```json
{
  "protocolVersion": 2,
  "requestId": "uuid-or-random-id",
  "command": "project.info",
  "args": {},
  "issuedAt": "2026-07-16T00:00:00.000Z",
  "status": "pending"
}
```

Every result repeats both `requestId` and `command`:

```json
{
  "protocolVersion": 2,
  "requestId": "same-id",
  "command": "project.info",
  "status": "success",
  "startedAt": "2026-07-16T00:00:00.100Z",
  "completedAt": "2026-07-16T00:00:00.300Z",
  "data": {}
}
```

The Node side writes a temporary file in the bridge directory and renames it to
`ae_command.json`. The panel uses the same temporary-file-and-rename pattern for
`ae_mcp_result.json`. A waiter accepts only an exact request ID; stale results
from another command cannot satisfy a call. Legacy bridge results remain
readable through `ae_health.latest_result`, but are never treated as a V2 match.

### Compact maximum-capability tools

The server exposes domain tools rather than one MCP tool per After Effects API.
Each domain takes a validated `operation` and an operation-specific `input`
object. This keeps initial MCP context bounded while supporting many actions.

| MCP tool | Operations |
|---|---|
| `ae_health` | `ping`, `capabilities`, `latest_result` |
| `ae_project` | `info`, `new`, `open`, `save`, `save_as`, `close` |
| `ae_assets` | `list`, `import`, `create_folder`, `relink`, `replace`, `set_proxy`, `clear_proxy` |
| `ae_composition` | `list`, `get`, `create`, `update`, `duplicate`, `remove`, `set_active`, `precompose` |
| `ae_layer` | `list`, `get`, `create`, `update`, `duplicate`, `remove`, `reorder`, `parent`, `set_matte` |
| `ae_property` | `get`, `set`, `list_tree` |
| `ae_animation` | `set_keyframe`, `set_keyframes`, `remove_keyframe`, `clear_keyframes`, `copy_keyframes`, `set_interpolation`, `set_ease`, `set_spatial_tangents`, `set_expression`, `time_remap` |
| `ae_effect` | `list`, `catalog`, `apply`, `remove`, `reorder`, `get_parameters`, `set_parameter`, `set_parameter_keyframe`, `apply_preset`, `apply_template` |
| `ae_mask` | `list`, `create`, `update`, `remove` |
| `ae_marker` | `list`, `add`, `update`, `remove` |
| `ae_render` | `queue`, `list`, `remove`, `start`, `pause`, `stop`, `render_frame` |
| `ae_batch` | `run` |
| `ae_script` | `execute` |

Layer creation covers text, shape, solid, null, adjustment, camera, light,
footage, audio, and composition layers. Batch execution wraps all operations in
one After Effects undo group and can stop on the first error.

### Compatibility

The new server keeps four migration tools enabled by default:

- `run-script`: queues a known legacy command only.
- `get-results`: reads the latest result without claiming correlation.
- `get-help`: points to the domain catalogue and install guide.
- `create-composition`: maps to `composition.create`.

Additional duplicate effect aliases and the manual `test-animation` script are
removed. The original `mcp-bridge-auto.jsx` remains in source history; the new
installer deploys `mcp-bridge-max.jsx` under a distinct panel name.

## Safety model

- `ae_script.execute` is registered for discoverability but rejects every call
  unless `AE_MCP_ALLOW_UNSAFE_SCRIPT=1` is set.
- An unsafe call must also include the exact confirmation string
  `I_UNDERSTAND_THIS_RUNS_IN_AFTER_EFFECTS` and a non-empty reason.
- File-bearing operations are validated on the Node side. Relative paths,
  NUL bytes, and paths outside configured roots are rejected. Allowed roots are
  supplied through `AE_MCP_ALLOWED_ROOTS`, separated by the platform delimiter.
- Destructive operations accept `dryRun`; the bridge returns the resolved
  target without mutating when it is true.
- `ae_batch.run` defaults to `stopOnError: true` and one undo group.
- The server performs no network requests and contains no telemetry or
  automatic updater.
- The installer never invokes `sudo` or PowerShell elevation automatically.
  It reports an exact manual command when application-folder permissions block
  installation.

## Visual verification

`ae_render.render_frame` uses `CompItem.saveFrameToPng` where available and
returns the absolute PNG path plus composition/time metadata. The MCP server
returns an image content item when the file exists and is below the configured
size limit; otherwise it returns the path and a structured warning. This gives
agents a deterministic way to inspect changes rather than assuming success from
the project model alone.

## Installation and migration

The repository provides:

- `npm run build`
- `npm test`
- `npm run doctor`
- `npm run install-bridge -- --dry-run`
- `npm run install-bridge -- --target <ScriptUI Panels directory>`

Documentation includes standard Node.js instructions and commands using the
Node/npm runtime bundled with the ChatGPT desktop app. MCP examples are supplied
for Codex, Claude Desktop/Code, and Cursor without embedding machine-specific
paths or credentials.

Migration is side by side:

1. Build the custom server.
2. Install `mcp-bridge-max.jsx` without deleting `mcp-bridge-auto.jsx`.
3. Register `AfterEffectsMCPMax` alongside `AfterEffectsMCP`.
4. Open the Max panel and run `ae_health.ping`, `ae_project.info`, and a
   disposable-project render-frame smoke test.
5. Disable the old MCP entry only after those checks pass.

Rollback consists of disabling `AfterEffectsMCPMax`, reopening the old panel,
and restoring the previous MCP entry. No After Effects project migration is
required.

## Testing

- Unit tests use Node's built-in test runner and esbuild, with no new testing
  framework dependency.
- Transport tests verify atomic JSON writes, request IDs, exact correlation,
  timeout behavior, and legacy-result handling.
- Tool tests verify catalogue completeness, operation validation, path gates,
  unsafe-script rejection, and legacy mappings.
- Static bridge tests verify that every catalogued command has a dispatcher,
  the V2 fields are written, and the known `test-animation` mismatch is absent.
- Installer tests verify platform path detection, explicit targets, dry-run,
  and no automatic elevation.
- Build, typecheck, unit tests, package audit, and `git diff --check` run before
  any branch is pushed.
- Live After Effects mutation tests are not run against the user's open project.
  The install guide uses a disposable project and marks UI-only checks clearly.

## Source attribution

The baseline and retained legacy code are MIT-licensed work by Dakkshin. New
capabilities are clean-room implementations informed by public feature surveys;
code is not copied from repositories unless its compatible license and notice
are recorded. `THIRD_PARTY_NOTICES.md` records the upstream baseline and the
repositories consulted for feature ideas.

## Out of scope for this release

- Background render farms or cloud rendering.
- Bundled media assets, commercial presets, or fonts.
- Automatic installation into Adobe application directories with elevation.
- Modifying the existing local Codex MCP registration before live validation.
- Claiming visual correctness without a rendered-frame inspection.
