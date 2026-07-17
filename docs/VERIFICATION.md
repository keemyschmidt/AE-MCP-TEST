# Release verification

## Scope

- Package: `after-effects-mcp-max@2.0.0`
- Branch: `agent/after-effects-mcp-max`
- Verification time: `2026-07-17T08:49:40Z`
- Upstream baseline: `Dakkshin/after-effects-mcp@88d5fbf`

## Runtime

- Node.js: `v24.14.0` (release minimum remains `>=20`)
- npm: `11.9.0`
- Platform: macOS, arm64 host
- Install method for verification: clean `npm ci` from `package-lock.json`

The Codex workspace did not expose `npm` directly on `PATH`, so npm 11.9.0 was invoked with the task's bundled Node runtime through a temporary pnpm `dlx` cache. No runtime path is committed to the package.

## Automated checks

| Check | Result |
|---|---|
| `npm ci` | pass; 96 packages installed without deprecation warnings |
| `npm run typecheck` | pass |
| `npm test` | pass; 52 tests, 0 failures |
| `npm run build` | pass |
| ExtendScript parse through Node `Function` constructor | pass |
| `git diff --check main...HEAD` | pass |
| `npm audit --json` | pass; 0 vulnerabilities across production and development dependencies |
| installer `--dry-run` | pass; target not created |
| doctor JSON with an isolated writable bridge directory | pass |

The test suite covers request correlation, atomic writes, concurrent call serialization, timeout cancellation, domain catalogue completeness, validation/path gates, raw-script gates, MCP registration, PNG output, destructive dry-run contracts, custom bridge directory support, safe installation, read-only diagnostics, client documentation, and release metadata.

## Build artifacts

| Artifact | Bytes |
|---|---:|
| `build/index.js` | 26,325 |
| `build/install-bridge.js` | 5,977 |
| `build/doctor.js` | 6,708 |
| `build/scripts/mcp-bridge-max.jsx` | 63,471 |
| `build/scripts/mcp-bridge-auto.jsx` | 75,351 |

## Package dry run

`npm pack --dry-run --json` completed successfully with the following final summary:

- File count: 29
- Packed size: 59,459 bytes
- Unpacked size: 266,807 bytes
- Includes server, installer, doctor, both panels, Korean/English docs, examples, license, changelog, notices, and this verification record.
- Excludes source worktrees, dependencies, test bundles, and local MCP configuration.

## Security notes

- Removed unused `node-fetch` and its transitive packages.
- Replaced `copyfiles` with a Node standard-library build helper, removing the deprecated `glob@7` and `inflight` development chain.
- Updated MCP SDK transitive dependencies within compatible ranges.
- Updated esbuild to 0.28.1 after the audit identified a development-server advisory in the prior version.
- Full `npm audit`, including development dependencies, reports zero vulnerabilities at the timestamp above.
- The runtime performs no network requests, telemetry, automatic updates, shell execution, or automatic privilege elevation.

## Live After Effects status

Not run automatically. This verification did not launch After Effects, mutate an open project, install into `/Applications`, or claim visual correctness. The user-run post-install gate is:

1. Open only `mcp-bridge-max.jsx` in After Effects.
2. Use a new disposable project.
3. Run `ae_health.capabilities`, `ae_health.ping`, and `ae_project.info`.
4. Create a short composition and test layer.
5. Run `ae_render.render_frame` to an allowed PNG path and inspect the returned frame.
6. Close the disposable project without saving.

See [INSTALL-KO.md](INSTALL-KO.md), [INSTALL.md](INSTALL.md), and [MIGRATION.md](MIGRATION.md) before disabling the original integration.
