# Changelog

All notable changes to After Effects MCP Max are documented here.

## 2.0.0 - 2026-07-17

### Added

- Protocol V2 requests and correlated results with unique IDs and atomic writes.
- Serialized transport execution to prevent overlapping calls from replacing the command file.
- Thirteen compact `ae_*` domain tools with a centralized operation catalogue.
- Expanded Max ScriptUI panel covering projects, assets, compositions, layers, properties, animation, effects, masks, markers, render queue, batches, and gated scripts.
- PNG frame rendering with image-content validation.
- File allowlists, destructive-operation dry runs, unsafe-script gates, and nested-batch limits.
- Safe, dry-runnable panel installer without automatic privilege elevation.
- Read-only doctor command and JSON output.
- Korean/English installation, API, migration, branch, troubleshooting, client configuration, and attribution documentation.

### Changed

- The default MCP surface is compact and domain-oriented.
- Legacy commands are limited to four migration tools.
- Bridge calls wait for an exact request ID instead of file freshness or command-name matching.

### Removed

- Automatic elevated copy behavior from the upstream installer.
- The unmatched `test-animation` command and duplicate effect aliases from the default tool surface.

### Compatibility

- The original `mcp-bridge-auto.jsx` remains in source and can coexist on disk.
- Side-by-side MCP migration uses the new name `AfterEffectsMCPMax`.
