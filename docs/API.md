# After Effects MCP Max API

The server exposes thirteen compact domain tools plus four migration tools. A domain tool accepts this common shape:

```json
{
  "operation": "operation_name",
  "input": {},
  "timeoutMs": 15000,
  "dryRun": false
}
```

- `operation` is required and must be listed below.
- `input` contains operation-specific values.
- `timeoutMs` is clamped to 250–120000 ms.
- `dryRun` is propagated only for operations marked destructive.

Bridge calls are serialized and return a Protocol V2 envelope containing the exact `requestId`, command, status, timestamps, and either `data` or `error`.

## Object references

Most operations default to the active composition when no composition reference is supplied. Prefer stable IDs when available.

```json
{
  "comp": { "compId": 123 },
  "layer": { "layerId": 456 },
  "propertyPath": ["ADBE Transform Group", "ADBE Position"]
}
```

- Composition: `compId`, `compName`, or `compIndex`.
- Layer: `layerId`, `layerName`, or `layerIndex`.
- Project item: `itemId`, `itemName`, or `itemIndex`.
- Effect/mask: index, name, match name, or `{ "index": 1 }` as accepted by the operation.
- Property path: array of numeric indices, display names, or Adobe match names.

## `ae_health`

| Command | Input | Result |
|---|---|---|
| `health.ping` | optional comp context | AE version, panel version, project and active comp |
| `health.capabilities` | none | all domains, bridge directory and safety state; local, no panel call |
| `health.latest_result` | none | latest JSON, including legacy results; local and not correlated |

## `ae_project`

| Command | Main input |
|---|---|
| `project.info` | `limit` |
| `project.new` | destructive; supports `dryRun` |
| `project.open` | absolute `path`; destructive; supports `dryRun` |
| `project.save` | saves the current named project |
| `project.save_as` | absolute `path` |
| `project.close` | `saveOption`: `save`, `prompt`, or `discard`; destructive |

## `ae_assets`

| Command | Main input |
|---|---|
| `assets.list` | none |
| `assets.import` | absolute `path`; optional `sequence`, `forceAlphabetical`, `importAs`, `parentFolder` |
| `assets.create_folder` | `name`, optional `parentFolder` |
| `assets.relink` | `item`, absolute `path`; destructive |
| `assets.replace` | `item`, absolute `path`; optional sequence flags; destructive |
| `assets.set_proxy` | `item`, absolute `path`; optional sequence flags |
| `assets.clear_proxy` | `item`; destructive |

## `ae_composition`

| Command | Main input |
|---|---|
| `composition.list` | none |
| `composition.get` | composition reference |
| `composition.create` | `name`, `width`, `height`; optional `pixelAspect`, `duration`, `frameRate`, `backgroundColor`, `parentFolder` |
| `composition.update` | composition reference plus editable scalar fields |
| `composition.duplicate` | composition reference, optional `newName` |
| `composition.remove` | composition reference; destructive |
| `composition.set_active` | composition reference |
| `composition.precompose` | composition reference, `layerIndices`, `name`, optional `moveAllAttributes`; destructive |

## `ae_layer`

| Command | Main input |
|---|---|
| `layer.list` | composition reference |
| `layer.get` | composition and layer references |
| `layer.create` | composition reference and `type` |
| `layer.update` | references plus scalar fields, `blendMode`, or `transform` |
| `layer.duplicate` | references, optional `newName` |
| `layer.remove` | references; destructive |
| `layer.reorder` | `placement`: `beginning`, `end`, `before`, or `after`; optional `relativeTo`; destructive |
| `layer.parent` | `parent` layer reference or `{ "none": true }` |
| `layer.set_matte` | `matteLayer`, `type` |

`layer.create` types are `text`, `shape`, `solid`, `adjustment`, `null`, `camera`, `light`, `footage`, `audio`, and `composition`. Shape types include rectangle, ellipse, star, and polygon.

## `ae_property`

| Command | Main input |
|---|---|
| `property.get` | references and `propertyPath` |
| `property.set` | references, `propertyPath`, `value` |
| `property.list_tree` | references, optional `propertyPath`, `maxDepth` 1–6 |

## `ae_animation`

| Command | Main input |
|---|---|
| `animation.set_keyframe` | references, `propertyPath`, `time`, `value` |
| `animation.set_keyframes` | references, `propertyPath`, monotonic `keyframes` array |
| `animation.remove_keyframe` | references, `propertyPath`, `keyIndex`; destructive |
| `animation.clear_keyframes` | references, `propertyPath`; destructive |
| `animation.copy_keyframes` | complete `source` and `target` references; optional `timeOffset` |
| `animation.set_interpolation` | references, `keyIndex`, `inType`, optional `outType` |
| `animation.set_ease` | references, `keyIndex`, `easeIn`, `easeOut` |
| `animation.set_spatial_tangents` | references, `keyIndex`, `inTangent`, `outTangent` |
| `animation.set_expression` | references, `propertyPath`, `expression`, optional `enabled` |
| `animation.time_remap` | references, `enabled` |

## `ae_effect`

| Command | Main input |
|---|---|
| `effect.list` | composition and layer references |
| `effect.catalog` | none |
| `effect.apply` | references, Adobe `matchName`, optional `name`, `settings` |
| `effect.remove` | references, `effect`; destructive |
| `effect.reorder` | references, `effect`, `index`; destructive |
| `effect.get_parameters` | references, `effect` |
| `effect.set_parameter` | references, `effect`, `parameter`, `value` |
| `effect.set_parameter_keyframe` | references, `effect`, `parameter`, `time`, `value` |
| `effect.apply_preset` | references and absolute `.ffx` `path` |
| `effect.apply_template` | references, `templateName`, optional indexed settings |

Built-in template names are `gaussian-blur`, `directional-blur`, `brightness-contrast`, `glow`, `drop-shadow`, `text-pop`, and `cinematic-look`. Availability depends on the installed After Effects build.

## `ae_mask`

| Command | Main input |
|---|---|
| `mask.list` | composition and layer references |
| `mask.create` | references; optional `name`, `mode`, `shape`, `opacity`, `feather`, `expansion` |
| `mask.update` | references, `mask`, changed fields |
| `mask.remove` | references, `mask`; destructive |

A mask shape contains `vertices`, optional `inTangents`, `outTangents`, and `closed`.

## `ae_marker`

| Command | Main input |
|---|---|
| `marker.list` | composition reference; add a layer reference for layer markers |
| `marker.add` | `time`; optional marker fields |
| `marker.update` | `keyIndex`; optional `time` and changed marker fields |
| `marker.remove` | `keyIndex`; destructive |

Marker fields include `comment`, `chapter`, `url`, `frameTarget`, `cuePointName`, `duration`, `label`, `protectedRegion`, and `parameters`.

## `ae_render`

| Command | Main input |
|---|---|
| `render.queue` | composition reference; optional absolute `outputPath`, output/render templates and time span |
| `render.list` | none |
| `render.remove` | `itemIndex`; destructive |
| `render.start` | none |
| `render.pause` | `paused` boolean |
| `render.stop` | destructive; availability depends on the AE API version |
| `render.render_frame` | composition reference, absolute `.png` `path`, optional `time` |

When `render.render_frame` returns an existing PNG under `AE_MCP_MAX_IMAGE_BYTES`, the server adds MCP image content after validating the PNG signature.

## `ae_batch`

`batch.run` requires a non-empty `operations` array and accepts at most 100 entries. Each entry has `domain`, `operation`, optional `input`, and optional `dryRun`. Nested batch calls are rejected. `stopOnError` defaults to true and After Effects wraps the batch in one undo group.

```json
{
  "operation": "run",
  "input": {
    "undoGroupName": "Build title card",
    "operations": [
      { "domain": "composition", "operation": "create", "input": { "name": "Title", "width": 1920, "height": 1080 } },
      { "domain": "layer", "operation": "create", "input": { "type": "text", "text": "Hello" } }
    ]
  }
}
```

## `ae_script`

`script.execute` is discoverable but locked by default. It requires all of the following:

1. MCP server environment `AE_MCP_ALLOW_UNSAFE_SCRIPT=1`.
2. Non-empty `reason`.
3. Exact `confirmation` value `I_UNDERSTAND_THIS_RUNS_IN_AFTER_EFFECTS`.
4. `script` containing the ExtendScript source.

The Max panel checks the confirmation again. Prefer typed domain operations; raw script can mutate or delete the open project.

## Migration tools

- `run-script`: queues one known upstream legacy command and returns its request ID.
- `get-results`: reads the latest file without claiming correlation.
- `get-help`: returns setup, bridge path, and known legacy commands.
- `create-composition`: waits for a correlated legacy `createComposition` result.

New workflows should use `ae_*` tools because they validate inputs and wait for exact results.

## Environment variables

| Variable | Default | Effect |
|---|---|---|
| `AE_MCP_BRIDGE_DIR` | `~/Documents/ae-mcp-bridge` | V2 request/result directory |
| `AE_MCP_ALLOWED_ROOTS` | Documents and Movies | Path-delimited file allowlist |
| `AE_MCP_ALLOW_UNSAFE_SCRIPT` | unset | `1` unlocks the first raw-script gate |
| `AE_MCP_MAX_IMAGE_BYTES` | 10485760 | Maximum PNG bytes returned as image content |

`AE_MCP_ALLOWED_ROOTS` uses `:` on macOS/Linux and `;` on Windows. Relative paths, NUL bytes, and resolved paths outside every root are rejected.
