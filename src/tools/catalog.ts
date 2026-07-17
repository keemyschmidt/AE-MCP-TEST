export interface OperationDefinition {
  readonly bridgeCommand: string | null;
  readonly required: readonly string[];
  readonly pathFields: readonly string[];
  readonly destructive: boolean;
}

function operation(
  bridgeCommand: string | null,
  options: {
    required?: readonly string[];
    pathFields?: readonly string[];
    destructive?: boolean;
  } = {},
): OperationDefinition {
  return Object.freeze({
    bridgeCommand,
    required: Object.freeze([...(options.required ?? [])]),
    pathFields: Object.freeze([...(options.pathFields ?? [])]),
    destructive: options.destructive ?? false,
  });
}

export const DOMAIN_OPERATIONS = Object.freeze({
  health: Object.freeze({
    ping: operation("health.ping"),
    capabilities: operation(null),
    latest_result: operation(null),
  }),
  project: Object.freeze({
    info: operation("project.info"),
    new: operation("project.new", { destructive: true }),
    open: operation("project.open", {
      required: ["path"],
      pathFields: ["path"],
      destructive: true,
    }),
    save: operation("project.save"),
    save_as: operation("project.save_as", {
      required: ["path"],
      pathFields: ["path"],
    }),
    close: operation("project.close", { destructive: true }),
  }),
  assets: Object.freeze({
    list: operation("assets.list"),
    import: operation("assets.import", {
      required: ["path"],
      pathFields: ["path"],
    }),
    create_folder: operation("assets.create_folder", { required: ["name"] }),
    relink: operation("assets.relink", {
      required: ["item", "path"],
      pathFields: ["path"],
      destructive: true,
    }),
    replace: operation("assets.replace", {
      required: ["item", "path"],
      pathFields: ["path"],
      destructive: true,
    }),
    set_proxy: operation("assets.set_proxy", {
      required: ["item", "path"],
      pathFields: ["path"],
    }),
    clear_proxy: operation("assets.clear_proxy", {
      required: ["item"],
      destructive: true,
    }),
  }),
  composition: Object.freeze({
    list: operation("composition.list"),
    get: operation("composition.get"),
    create: operation("composition.create", {
      required: ["name", "width", "height"],
    }),
    update: operation("composition.update"),
    duplicate: operation("composition.duplicate"),
    remove: operation("composition.remove", { destructive: true }),
    set_active: operation("composition.set_active"),
    precompose: operation("composition.precompose", {
      required: ["layerIndices", "name"],
      destructive: true,
    }),
  }),
  layer: Object.freeze({
    list: operation("layer.list"),
    get: operation("layer.get"),
    create: operation("layer.create", { required: ["type"] }),
    update: operation("layer.update"),
    duplicate: operation("layer.duplicate"),
    remove: operation("layer.remove", { destructive: true }),
    reorder: operation("layer.reorder", {
      required: ["placement"],
      destructive: true,
    }),
    parent: operation("layer.parent", { required: ["parent"] }),
    set_matte: operation("layer.set_matte", {
      required: ["matteLayer", "type"],
    }),
  }),
  property: Object.freeze({
    get: operation("property.get", { required: ["propertyPath"] }),
    set: operation("property.set", {
      required: ["propertyPath", "value"],
    }),
    list_tree: operation("property.list_tree"),
  }),
  animation: Object.freeze({
    set_keyframe: operation("animation.set_keyframe", {
      required: ["propertyPath", "time", "value"],
    }),
    set_keyframes: operation("animation.set_keyframes", {
      required: ["propertyPath", "keyframes"],
    }),
    remove_keyframe: operation("animation.remove_keyframe", {
      required: ["propertyPath", "keyIndex"],
      destructive: true,
    }),
    clear_keyframes: operation("animation.clear_keyframes", {
      required: ["propertyPath"],
      destructive: true,
    }),
    copy_keyframes: operation("animation.copy_keyframes", {
      required: ["source", "target"],
    }),
    set_interpolation: operation("animation.set_interpolation", {
      required: ["propertyPath", "keyIndex", "inType"],
    }),
    set_ease: operation("animation.set_ease", {
      required: ["propertyPath", "keyIndex", "easeIn", "easeOut"],
    }),
    set_spatial_tangents: operation("animation.set_spatial_tangents", {
      required: ["propertyPath", "keyIndex", "inTangent", "outTangent"],
    }),
    set_expression: operation("animation.set_expression", {
      required: ["propertyPath", "expression"],
    }),
    time_remap: operation("animation.time_remap", { required: ["enabled"] }),
  }),
  effect: Object.freeze({
    list: operation("effect.list"),
    catalog: operation("effect.catalog"),
    apply: operation("effect.apply", { required: ["matchName"] }),
    remove: operation("effect.remove", {
      required: ["effect"],
      destructive: true,
    }),
    reorder: operation("effect.reorder", {
      required: ["effect", "index"],
      destructive: true,
    }),
    get_parameters: operation("effect.get_parameters", {
      required: ["effect"],
    }),
    set_parameter: operation("effect.set_parameter", {
      required: ["effect", "parameter", "value"],
    }),
    set_parameter_keyframe: operation("effect.set_parameter_keyframe", {
      required: ["effect", "parameter", "time", "value"],
    }),
    apply_preset: operation("effect.apply_preset", {
      required: ["path"],
      pathFields: ["path"],
    }),
    apply_template: operation("effect.apply_template", {
      required: ["templateName"],
    }),
  }),
  mask: Object.freeze({
    list: operation("mask.list"),
    create: operation("mask.create"),
    update: operation("mask.update", { required: ["mask"] }),
    remove: operation("mask.remove", {
      required: ["mask"],
      destructive: true,
    }),
  }),
  marker: Object.freeze({
    list: operation("marker.list"),
    add: operation("marker.add", { required: ["time"] }),
    update: operation("marker.update", { required: ["keyIndex"] }),
    remove: operation("marker.remove", {
      required: ["keyIndex"],
      destructive: true,
    }),
  }),
  render: Object.freeze({
    queue: operation("render.queue", { pathFields: ["outputPath"] }),
    list: operation("render.list"),
    remove: operation("render.remove", {
      required: ["itemIndex"],
      destructive: true,
    }),
    start: operation("render.start"),
    pause: operation("render.pause", { required: ["paused"] }),
    stop: operation("render.stop", { destructive: true }),
    render_frame: operation("render.render_frame", {
      required: ["path"],
      pathFields: ["path"],
    }),
  }),
  batch: Object.freeze({
    run: operation("batch.run", { required: ["operations"] }),
  }),
  script: Object.freeze({
    execute: operation("script.execute", {
      required: ["script", "reason", "confirmation"],
      destructive: true,
    }),
  }),
});

export type DomainName = keyof typeof DOMAIN_OPERATIONS;

export const DOMAIN_DESCRIPTIONS: Record<DomainName, string> = {
  health: "Inspect bridge health, capabilities, and the latest result",
  project: "Create, open, save, close, and inspect After Effects projects",
  assets: "Import, list, relink, replace, and proxy project assets",
  composition: "Create, inspect, update, duplicate, remove, and precompose comps",
  layer: "Create and manage all common After Effects layer types",
  property: "Read, write, and inspect generic After Effects property trees",
  animation: "Manage keyframes, easing, interpolation, expressions, and time remap",
  effect: "Inspect and manage effects, parameters, presets, and templates",
  mask: "List, create, update, and remove masks",
  marker: "Manage composition and layer markers",
  render: "Manage the render queue and render a verification frame",
  batch: "Execute multiple typed operations in one undo group",
  script: "Execute explicitly authorized raw ExtendScript",
};
