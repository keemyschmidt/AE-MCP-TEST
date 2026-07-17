# After Effects MCP Max installation

This guide installs `AfterEffectsMCPMax` beside an existing `AfterEffectsMCP` entry. Keep the old integration enabled until the new server passes a disposable-project smoke test.

## Requirements

- Adobe After Effects 2022 or newer on macOS or Windows
- Node.js 20 or newer with npm
- Git

Do not test mutations against an open production project.

## Build and verify

```bash
git clone https://github.com/keemyschmidt/AE-MCP-TEST.git
cd AE-MCP-TEST
git switch agent/after-effects-mcp-max
npm ci
npm run build
npm test
npm run doctor
```

For machine-readable diagnostics, run `npm run doctor -- --json`. The doctor is read-only.

Codex desktop may expose a bundled workspace runtime inside a task, but those internal paths vary by app release. Ask Codex to load the workspace dependencies and use the exact paths it reports for that task; do not commit them. A normal Node.js 20+ installation is the supported general setup.

## Install the ScriptUI panel

Preview first:

```bash
npm run install-bridge -- --dry-run
```

Then install an auto-detected version or select one:

```bash
npm run install-bridge
npm run install-bridge -- --version 2026
```

Use an explicit ScriptUI Panels directory when detection fails:

```bash
npm run install-bridge -- --target "/Applications/Adobe After Effects 2026/Scripts/ScriptUI Panels"
```

```powershell
npm run install-bridge -- --target "C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\Scripts\ScriptUI Panels"
```

The installer copies only `mcp-bridge-max.jsx`. It never requests elevation automatically. If the application directory is protected, review and run the manual copy command printed in the error.

## Enable and open the panel

1. Enable “Allow Scripts to Write Files and Access Network” in After Effects Scripting & Expressions preferences.
2. Restart After Effects.
3. Open Window > `mcp-bridge-max.jsx`.
4. Leave “Auto-run commands” enabled.

Do not leave `mcp-bridge-auto.jsx` and `mcp-bridge-max.jsx` in Auto-run at the same time because both watch the default command file.

## Register the MCP server

For Codex, copy the current TOML example and replace every placeholder with an absolute path:

```bash
cp .codex/config.toml.example .codex/config.toml
```

Codex reads project `.codex/config.toml` only for trusted projects. You may instead place the table in `~/.codex/config.toml`, or add it through Settings > MCP servers as a STDIO server. See the [official Codex MCP documentation](https://developers.openai.com/codex/mcp/).

For Claude Code/Desktop and Cursor, start from the JSON example:

```bash
cp .mcp.json.example .mcp.json
```

Claude Code can also register it with:

```bash
claude mcp add AfterEffectsMCPMax --scope project -- node /ABSOLUTE/PATH/TO/AE-MCP-TEST/build/index.js
claude mcp list
```

Cursor accepts the same `mcpServers` shape in `.cursor/mcp.json` or its MCP settings UI. Check the [Claude Code](https://docs.anthropic.com/en/docs/claude-code/mcp) and [Cursor](https://docs.cursor.com/context/model-context-protocol) product docs if their UI changes.

## Environment

- `AE_MCP_BRIDGE_DIR`: command/result directory; defaults to `~/Documents/ae-mcp-bridge`.
- `AE_MCP_ALLOWED_ROOTS`: path-delimited allowlist for file input/output.
- `AE_MCP_MAX_IMAGE_BYTES`: maximum returned PNG size; defaults to 10 MiB.
- `AE_MCP_ALLOW_UNSAFE_SCRIPT`: set to `1` only when intentionally enabling the raw-script gate.

## Disposable-project smoke test

With only the Max panel active, call `ae_health.capabilities`, `ae_health.ping`, and `ae_project.info`. Create a short test composition and layer, then call `ae_render.render_frame` to an allowed PNG path and inspect the returned image. Close the test project without saving.

For update, uninstall, side-by-side migration, and rollback, read [MIGRATION.md](MIGRATION.md). For timeouts and permission errors, read [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
