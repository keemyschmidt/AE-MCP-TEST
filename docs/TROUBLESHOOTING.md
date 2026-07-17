# Troubleshooting

## `Timed out waiting for request ...`

1. Confirm After Effects is open.
2. Open Window > `mcp-bridge-max.jsx` and enable Auto-run.
3. Close or disable Auto-run in `mcp-bridge-auto.jsx`.
4. Verify the server and panel use the same bridge directory. The server reports it in stderr and `ae_health.capabilities`; the default is `~/Documents/ae-mcp-bridge`.
5. Run `npm run doctor`.
6. Inspect `ae_command.json` and `ae_mcp_result.json` only after copying them elsewhere; do not edit them while the panel is polling.

A result with another request ID is intentionally ignored. Repeated stale results usually mean the wrong panel is open or After Effects cannot write the result file.

## Panel is missing from the Window menu

- Confirm `mcp-bridge-max.jsx` exists in the exact version's ScriptUI Panels directory.
- Run `npm run install-bridge -- --dry-run --version 2026` and compare the destination.
- Restart After Effects after copying the file.
- On Windows, check the `Support Files\Scripts\ScriptUI Panels` level.

## Installer permission error

The installer deliberately does not elevate itself. Review the printed Source, Destination, and manual copy command. Close After Effects, then copy through Finder/File Explorer or an administrator terminal you opened yourself.

Never replace `mcp-bridge-auto.jsx`; the Max file has a distinct name.

## Doctor says bridge directory is not writable

- Check After Effects and terminal privacy/file permissions for Documents.
- Set `AE_MCP_BRIDGE_DIR` to a writable absolute directory in the MCP server environment and restart both server and panel configuration consistently.
- If a sandboxed client is running the server, explicitly grant that directory to the client.

The Max panel currently uses the Documents default. For a custom bridge directory, ensure both sides are configured to the same location before relying on it.

## `input.path is outside AE_MCP_ALLOWED_ROOTS`

Use an absolute path under one of the configured roots, or add the intended media/render directory to `AE_MCP_ALLOWED_ROOTS`. Use `:` between roots on macOS/Linux and `;` on Windows. Restart the MCP server after changing environment variables.

Do not solve the error by allowing the filesystem root unless that broad access is intentional.

## Raw script is disabled

This is the expected default. Prefer typed `ae_*` operations. If a missing API genuinely requires raw ExtendScript, read the `ae_script` safety section in [API.md](API.md), enable the environment gate only for that server, provide a reason and exact confirmation, then disable it again.

## Render frame returns text but no image

- Ensure the output path ends in `.png` and is under an allowed root.
- Verify After Effects created a valid PNG.
- Increase `AE_MCP_MAX_IMAGE_BYTES` only when the file exceeds the default 10 MiB limit.
- The server validates the PNG signature before returning MCP image content.

## Two requests interfere

The Node transport serializes calls, but two separate server processes or two Auto-run panels can still compete for the same files. Keep one Max server process per bridge directory and only one active panel. If isolation is required, give each server a separate `AE_MCP_BRIDGE_DIR` and matching panel setup.

## Effects or templates are unavailable

Effect match names and bundled effects vary by After Effects edition/version. Call `ae_effect.catalog`, verify the effect is installed, then use its Adobe match name. Template application stops with an error when a required effect is unavailable.

## Live AE verification status

Automated repository tests do not launch or mutate After Effects. Passing `npm run check` verifies source contracts and Node behavior, not visual correctness. Always run the disposable-project frame test in [INSTALL-KO.md](INSTALL-KO.md) or [INSTALL.md](INSTALL.md).
