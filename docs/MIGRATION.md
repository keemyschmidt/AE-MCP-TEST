# Side-by-side migration and rollback

## Objective

Move from the upstream `AfterEffectsMCP` server and `mcp-bridge-auto.jsx` panel to `AfterEffectsMCPMax` and `mcp-bridge-max.jsx` without overwriting the working setup.

## Migration

1. Build and test the release branch.
2. Run the Max installer with `--dry-run`, then install the distinct Max panel.
3. Keep the original MCP entry named `AfterEffectsMCP` enabled.
4. Add a second entry named `AfterEffectsMCPMax` pointing to this repository's absolute `build/index.js`.
5. Close `mcp-bridge-auto.jsx`; open only `mcp-bridge-max.jsx` with Auto-run enabled.
6. Restart the MCP client.
7. In a new empty After Effects project, call `ae_health.capabilities`, `ae_health.ping`, `ae_project.info`, then render and inspect one test frame.
8. Only after those checks pass, disable the old `AfterEffectsMCP` entry. Do not delete it yet.

The two panel files can coexist on disk. They should not both poll the same default command file at once.

## Mapping old calls

| Old usage | Max usage |
|---|---|
| `create-composition` | `ae_composition` with `operation: "create"` |
| `run-script: listCompositions` | `ae_composition` with `operation: "list"` |
| `run-script: getProjectInfo` | `ae_project` with `operation: "info"` |
| `get-results` | correlated domain result or `ae_health.latest_result` for diagnostics |
| effect aliases | `ae_effect` operations |
| ad-hoc animation script | `ae_animation`, `ae_property`, or gated `ae_script` last |

Four migration tools remain available: `run-script`, `get-results`, `get-help`, and `create-composition`. They are compatibility aids, not the preferred API.

## Rollback

1. Stop issuing MCP calls and close `mcp-bridge-max.jsx`.
2. Disable or remove the `AfterEffectsMCPMax` MCP entry.
3. Re-enable `AfterEffectsMCP`.
4. Open `mcp-bridge-auto.jsx` and confirm its Auto-run checkbox.
5. Restart the MCP client and run the old read-only project-info call.
6. Optionally remove `mcp-bridge-max.jsx` from ScriptUI Panels after After Effects is closed.

Rollback does not modify `.aep` files or require project conversion. Normal After Effects undo/history rules still apply to changes already made to an open project.

## Updating a migrated installation

```bash
git fetch origin
git switch agent/after-effects-mcp-max
git pull --ff-only
npm ci
npm run check
npm run install-bridge -- --dry-run
npm run install-bridge
npm run doctor
```

Restart After Effects and the MCP client, then repeat the disposable-project checks.
