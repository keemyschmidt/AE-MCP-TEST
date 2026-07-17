// After Effects MCP Max ScriptUI bridge
// Protocol V2, side-by-side with the upstream mcp-bridge-auto.jsx panel.

var AE_MCP_MAX_VERSION = "2.0.0";
var lastHandledRequestId = "";
var aeMcpMaxChecking = false;
var aeMcpMaxPanel = null;
var aeMcpMaxStatus = null;
var aeMcpMaxLog = null;
var aeMcpMaxAutoRun = null;
var aeMcpMaxTaskId = typeof aeMcpMaxTaskId === "number" ? aeMcpMaxTaskId : 0;

// ExtendScript releases bundled with older After Effects versions may not expose JSON.
if (typeof JSON === "undefined") {
    JSON = {};
}
if (typeof JSON.parse !== "function") {
    JSON.parse = function (text) {
        return eval("(" + text + ")");
    };
}
if (typeof JSON.stringify !== "function") {
    (function () {
        function escapeJsonString(value) {
            return String(value)
                .replace(/\\/g, "\\\\")
                .replace(/\"/g, '\\"')
                .replace(/\n/g, "\\n")
                .replace(/\r/g, "\\r")
                .replace(/\t/g, "\\t");
        }

        function encodeJson(value) {
            if (value === null || value === undefined) return "null";
            if (typeof value === "number" || typeof value === "boolean") return String(value);
            if (typeof value === "string") return '\"' + escapeJsonString(value) + '\"';
            if (value instanceof Array) {
                var encodedItems = [];
                for (var itemIndex = 0; itemIndex < value.length; itemIndex++) {
                    encodedItems.push(encodeJson(value[itemIndex]));
                }
                return "[" + encodedItems.join(",") + "]";
            }
            if (typeof value === "object") {
                var encodedProperties = [];
                for (var propertyName in value) {
                    if (value.hasOwnProperty(propertyName) && typeof value[propertyName] !== "function" && typeof value[propertyName] !== "undefined") {
                        encodedProperties.push('\"' + escapeJsonString(propertyName) + '\":' + encodeJson(value[propertyName]));
                    }
                }
                return "{" + encodedProperties.join(",") + "}";
            }
            return "null";
        }

        JSON.stringify = function (value) {
            return encodeJson(value);
        };
    })();
}

function isoTimestamp() {
    var date = new Date();
    return typeof date.toISOString === "function" ? date.toISOString() : String(date);
}

function bridgeDirectory() {
    var configuredDirectory = "";
    try {
        configuredDirectory = $.getenv("AE_MCP_BRIDGE_DIR") || "";
    } catch (environmentError) {}
    var directory = new Folder(configuredDirectory || (Folder.myDocuments.fsName + "/ae-mcp-bridge"));
    if (!directory.exists && !directory.create()) {
        throw new Error("Unable to create bridge directory: " + directory.fsName);
    }
    return directory;
}

function commandFilePath() {
    return bridgeDirectory().fsName + "/ae_command.json";
}

function resultFilePath() {
    return bridgeDirectory().fsName + "/ae_mcp_result.json";
}

function logMax(message) {
    if (aeMcpMaxLog) {
        aeMcpMaxLog.text = new Date().toLocaleTimeString() + ": " + message + "\n" + aeMcpMaxLog.text;
        if (aeMcpMaxLog.text.length > 12000) {
            aeMcpMaxLog.text = aeMcpMaxLog.text.substring(0, 12000);
        }
    }
}

function readJsonFile(filePath) {
    var file = new File(filePath);
    if (!file.exists || !file.open("r")) {
        return null;
    }
    file.encoding = "UTF-8";
    var content = file.read();
    file.close();
    if (!content) {
        return null;
    }
    return (typeof JSON !== "undefined" && JSON.parse) ? JSON.parse(content) : eval("(" + content + ")");
}

function writeJsonAtomically(filePath, value) {
    var target = new File(filePath);
    var temporary = new File(filePath + ".tmp");
    temporary.encoding = "UTF-8";
    if (!temporary.open("w")) {
        throw new Error("Unable to open temporary file: " + temporary.fsName);
    }
    if (!temporary.write(JSON.stringify(value, null, 2))) {
        temporary.close();
        throw new Error("Unable to write temporary file: " + temporary.fsName);
    }
    temporary.close();
    if (target.exists && !target.remove()) {
        temporary.remove();
        throw new Error("Unable to replace file: " + target.fsName);
    }
    if (!temporary.rename(target.name)) {
        temporary.remove();
        throw new Error("Unable to publish file: " + target.fsName);
    }
}

function writeResultAtomically(value) {
    writeJsonAtomically(resultFilePath(), value);
}

function updateCommandStatus(commandData, status) {
    var current = readJsonFile(commandFilePath());
    if (!current || current.requestId !== commandData.requestId) {
        throw new Error("Command file changed before status update for request " + commandData.requestId);
    }
    current.status = status;
    writeJsonAtomically(commandFilePath(), current);
}

function requireProject() {
    if (!app.project) {
        throw new Error("After Effects has no open project");
    }
    return app.project;
}

function asArray(value) {
    return value instanceof Array ? value : [];
}

function finiteNumber(value, fallback) {
    var number = Number(value);
    return isFinite(number) ? number : fallback;
}

function shallowCopy(object) {
    var result = {};
    for (var key in object) {
        if (object.hasOwnProperty(key)) {
            result[key] = object[key];
        }
    }
    return result;
}

function serializeValue(value, depth) {
    var currentDepth = depth || 0;
    if (currentDepth > 6) {
        return "[max depth]";
    }
    if (value === null || value === undefined) {
        return null;
    }
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        return value;
    }
    if (value instanceof File || value instanceof Folder) {
        return value.fsName;
    }
    if (value instanceof Array) {
        var arrayResult = [];
        var length = Math.min(value.length, 2000);
        for (var i = 0; i < length; i++) {
            arrayResult.push(serializeValue(value[i], currentDepth + 1));
        }
        return arrayResult;
    }
    try {
        if (value.vertices !== undefined && value.inTangents !== undefined) {
            return {
                vertices: serializeValue(value.vertices, currentDepth + 1),
                inTangents: serializeValue(value.inTangents, currentDepth + 1),
                outTangents: serializeValue(value.outTangents, currentDepth + 1),
                closed: Boolean(value.closed)
            };
        }
    } catch (shapeError) {}
    return String(value);
}

function itemType(item) {
    if (item instanceof CompItem) return "composition";
    if (item instanceof FolderItem) return "folder";
    if (item instanceof FootageItem) {
        try {
            if (item.mainSource instanceof SolidSource) return "solid";
        } catch (sourceError) {}
        return "footage";
    }
    return "item";
}

function itemSummary(item) {
    var summary = {
        id: item.id,
        index: item.index,
        name: item.name,
        type: itemType(item)
    };
    if (item.parentFolder) summary.parentFolderId = item.parentFolder.id;
    if (item instanceof CompItem || item instanceof FootageItem) {
        summary.width = item.width;
        summary.height = item.height;
        summary.duration = item.duration;
        summary.frameRate = item.frameRate;
    }
    if (item instanceof CompItem) summary.numLayers = item.numLayers;
    if (item instanceof FootageItem) {
        summary.hasAudio = item.hasAudio;
        summary.hasVideo = item.hasVideo;
        summary.file = item.file ? item.file.fsName : null;
        summary.useProxy = item.useProxy;
    }
    return summary;
}

function compSummary(comp) {
    var summary = itemSummary(comp);
    summary.pixelAspect = comp.pixelAspect;
    summary.bgColor = serializeValue(comp.bgColor);
    summary.workAreaStart = comp.workAreaStart;
    summary.workAreaDuration = comp.workAreaDuration;
    summary.displayStartTime = comp.displayStartTime;
    return summary;
}

function layerType(layer) {
    if (layer instanceof CameraLayer) return "camera";
    if (layer instanceof LightLayer) return "light";
    if (layer instanceof ShapeLayer) return "shape";
    if (layer instanceof TextLayer) return "text";
    if (layer instanceof AVLayer) {
        if (layer.nullLayer) return "null";
        if (layer.adjustmentLayer) return "adjustment";
        if (layer.source instanceof CompItem) return "composition";
        return "av";
    }
    return "layer";
}

function layerSummary(layer) {
    var result = {
        id: layer.id,
        index: layer.index,
        name: layer.name,
        type: layerType(layer),
        enabled: layer.enabled,
        locked: layer.locked,
        shy: layer.shy,
        solo: layer.solo,
        threeDLayer: layer.threeDLayer,
        inPoint: layer.inPoint,
        outPoint: layer.outPoint,
        startTime: layer.startTime,
        stretch: layer.stretch
    };
    if (layer.parent) result.parentId = layer.parent.id;
    if (layer instanceof AVLayer && layer.source) result.sourceId = layer.source.id;
    return result;
}

function selectorFrom(args, key) {
    if (args && args[key] && typeof args[key] === "object") return args[key];
    return args || {};
}

function resolveItem(reference) {
    var project = requireProject();
    var ref = reference || {};
    if (typeof ref === "number") ref = { itemIndex: ref };
    for (var i = 1; i <= project.numItems; i++) {
        var item = project.item(i);
        if (ref.id !== undefined && item.id === Number(ref.id)) return item;
        if (ref.itemId !== undefined && item.id === Number(ref.itemId)) return item;
        if (ref.name !== undefined && item.name === ref.name) return item;
        if (ref.itemName !== undefined && item.name === ref.itemName) return item;
    }
    var index = ref.index !== undefined ? ref.index : ref.itemIndex;
    if (index !== undefined && project.item(Number(index))) return project.item(Number(index));
    throw new Error("Project item could not be resolved");
}

function resolveComp(args) {
    var project = requireProject();
    var ref = selectorFrom(args, "comp");
    for (var i = 1; i <= project.numItems; i++) {
        var item = project.item(i);
        if (!(item instanceof CompItem)) continue;
        if (ref.compId !== undefined && item.id === Number(ref.compId)) return item;
        if (ref.id !== undefined && item.id === Number(ref.id)) return item;
        if (ref.compName !== undefined && item.name === ref.compName) return item;
        if (ref.name !== undefined && item.name === ref.name) return item;
    }
    var index = ref.compIndex !== undefined ? ref.compIndex : ref.index;
    if (index !== undefined) {
        var indexed = project.item(Number(index));
        if (indexed instanceof CompItem) return indexed;
    }
    if (project.activeItem instanceof CompItem) return project.activeItem;
    throw new Error("Composition could not be resolved");
}

function resolveLayer(comp, args) {
    var ref = selectorFrom(args, "layer");
    for (var i = 1; i <= comp.numLayers; i++) {
        var layer = comp.layer(i);
        if (ref.layerId !== undefined && layer.id === Number(ref.layerId)) return layer;
        if (ref.id !== undefined && layer.id === Number(ref.id)) return layer;
        if (ref.layerName !== undefined && layer.name === ref.layerName) return layer;
        if (ref.name !== undefined && layer.name === ref.name) return layer;
    }
    var index = ref.layerIndex !== undefined ? ref.layerIndex : ref.index;
    if (index !== undefined && comp.layer(Number(index))) return comp.layer(Number(index));
    throw new Error("Layer could not be resolved in composition " + comp.name);
}

function findChildProperty(group, segment) {
    if (typeof segment === "number") return group.property(segment);
    var direct = group.property(segment);
    if (direct) return direct;
    for (var i = 1; i <= group.numProperties; i++) {
        var child = group.property(i);
        if (child.name === segment || child.matchName === segment) return child;
    }
    return null;
}

function resolveProperty(layer, args) {
    var path = asArray(args.propertyPath);
    if (path.length === 0) throw new Error("propertyPath must contain at least one segment");
    var current = layer;
    for (var i = 0; i < path.length; i++) {
        current = findChildProperty(current, path[i]);
        if (!current) throw new Error("Property not found at segment " + path[i]);
    }
    return current;
}

function propertySummary(property, depth, maxDepth) {
    var result = {
        name: property.name,
        matchName: property.matchName,
        propertyIndex: property.propertyIndex,
        propertyType: property.propertyType,
        numKeys: property.numKeys || 0
    };
    try { result.value = serializeValue(property.value); } catch (valueError) {}
    try { result.expression = property.expression; result.expressionEnabled = property.expressionEnabled; } catch (expressionError) {}
    if (depth < maxDepth && property.numProperties) {
        result.children = [];
        for (var i = 1; i <= property.numProperties; i++) {
            result.children.push(propertySummary(property.property(i), depth + 1, maxDepth));
        }
    }
    return result;
}

function dryRunResult(command, target) {
    return { dryRun: true, command: command, target: target };
}

function projectInfo(args) {
    var project = requireProject();
    var limit = Math.max(1, Math.min(Number(args.limit || 200), 2000));
    var items = [];
    for (var i = 1; i <= Math.min(project.numItems, limit); i++) items.push(itemSummary(project.item(i)));
    return {
        name: project.file ? project.file.name : "Untitled Project",
        path: project.file ? project.file.fsName : null,
        numItems: project.numItems,
        bitsPerChannel: project.bitsPerChannel,
        dirty: project.dirty,
        activeComposition: project.activeItem instanceof CompItem ? compSummary(project.activeItem) : null,
        items: items,
        truncated: project.numItems > limit
    };
}

function projectNew(args) {
    if (args.dryRun) return dryRunResult("project.new", { currentProject: projectInfo({ limit: 1 }).name });
    var created = app.newProject();
    if (!created) throw new Error("After Effects cancelled creation of a new project");
    return projectInfo({ limit: 20 });
}

function projectOpen(args) {
    var file = new File(args.path);
    if (!file.exists) throw new Error("Project file does not exist: " + file.fsName);
    if (args.dryRun) return dryRunResult("project.open", { path: file.fsName });
    app.open(file);
    return projectInfo({ limit: 20 });
}

function projectSave(args) {
    var project = requireProject();
    if (!project.file) throw new Error("Untitled project requires project.save_as");
    project.save();
    return { saved: true, path: project.file.fsName };
}

function projectSaveAs(args) {
    var file = new File(args.path);
    requireProject().save(file);
    return { saved: true, path: file.fsName };
}

function closeOption(name) {
    if (name === "save") return CloseOptions.SAVE_CHANGES;
    if (name === "prompt") return CloseOptions.PROMPT_TO_SAVE_CHANGES;
    return CloseOptions.DO_NOT_SAVE_CHANGES;
}

function projectClose(args) {
    var project = requireProject();
    if (args.dryRun) return dryRunResult("project.close", { name: project.file ? project.file.name : "Untitled Project" });
    return { closed: project.close(closeOption(args.saveOption)), saveOption: args.saveOption || "discard" };
}

function assetsList(args) {
    var project = requireProject();
    var items = [];
    for (var i = 1; i <= project.numItems; i++) {
        var item = project.item(i);
        if (item instanceof FootageItem || item instanceof FolderItem) items.push(itemSummary(item));
    }
    return { assets: items };
}

function assetsImport(args) {
    var file = new File(args.path);
    if (!file.exists) throw new Error("Import file does not exist: " + file.fsName);
    var options = new ImportOptions(file);
    if (args.sequence !== undefined) options.sequence = Boolean(args.sequence);
    if (args.forceAlphabetical !== undefined) options.forceAlphabetical = Boolean(args.forceAlphabetical);
    if (args.importAs === "composition") options.importAs = ImportAsType.COMP;
    if (args.importAs === "footage") options.importAs = ImportAsType.FOOTAGE;
    if (args.importAs === "project") options.importAs = ImportAsType.PROJECT;
    var item = requireProject().importFile(options);
    if (args.parentFolder) item.parentFolder = resolveItem(args.parentFolder);
    return itemSummary(item);
}

function assetsCreateFolder(args) {
    var folder = requireProject().items.addFolder(args.name);
    if (args.parentFolder) folder.parentFolder = resolveItem(args.parentFolder);
    return itemSummary(folder);
}

function requireFootage(reference) {
    var item = resolveItem(reference);
    if (!(item instanceof FootageItem)) throw new Error("Selected item is not footage: " + item.name);
    return item;
}

function assetsReplace(args, commandName) {
    var footage = requireFootage(args.item);
    var file = new File(args.path);
    if (!file.exists) throw new Error("Replacement file does not exist: " + file.fsName);
    if (args.dryRun) return dryRunResult(commandName || "assets.replace", { item: itemSummary(footage), path: file.fsName });
    if (args.sequence) footage.replaceWithSequence(file, Boolean(args.forceAlphabetical));
    else footage.replace(file);
    return itemSummary(footage);
}

function assetsSetProxy(args) {
    var footage = requireFootage(args.item);
    var file = new File(args.path);
    if (!file.exists) throw new Error("Proxy file does not exist: " + file.fsName);
    if (args.sequence) footage.setProxyWithSequence(file, Boolean(args.forceAlphabetical));
    else footage.setProxy(file);
    return itemSummary(footage);
}

function assetsClearProxy(args) {
    var footage = requireFootage(args.item);
    if (args.dryRun) return dryRunResult("assets.clear_proxy", itemSummary(footage));
    footage.setProxyToNone();
    return itemSummary(footage);
}

function compositionList(args) {
    var project = requireProject();
    var compositions = [];
    for (var i = 1; i <= project.numItems; i++) {
        if (project.item(i) instanceof CompItem) compositions.push(compSummary(project.item(i)));
    }
    return { compositions: compositions };
}

function compositionCreate(args) {
    var comp = requireProject().items.addComp(
        args.name,
        Number(args.width),
        Number(args.height),
        finiteNumber(args.pixelAspect, 1),
        finiteNumber(args.duration, 10),
        finiteNumber(args.frameRate, 30)
    );
    if (args.backgroundColor) comp.bgColor = args.backgroundColor;
    if (args.parentFolder) comp.parentFolder = resolveItem(args.parentFolder);
    return compSummary(comp);
}

function compositionUpdate(args) {
    var comp = resolveComp(args);
    var fields = ["name", "width", "height", "pixelAspect", "duration", "frameRate", "workAreaStart", "workAreaDuration", "displayStartTime"];
    for (var i = 0; i < fields.length; i++) {
        if (args[fields[i]] !== undefined) comp[fields[i]] = args[fields[i]];
    }
    if (args.backgroundColor) comp.bgColor = args.backgroundColor;
    return compSummary(comp);
}

function compositionDuplicate(args) {
    var duplicate = resolveComp(args).duplicate();
    if (args.newName) duplicate.name = args.newName;
    return compSummary(duplicate);
}

function compositionRemove(args) {
    var comp = resolveComp(args);
    var summary = compSummary(comp);
    if (args.dryRun) return dryRunResult("composition.remove", summary);
    comp.remove();
    return { removed: true, composition: summary };
}

function compositionSetActive(args) {
    var comp = resolveComp(args);
    var viewer = comp.openInViewer();
    return { active: Boolean(viewer), composition: compSummary(comp) };
}

function compositionPrecompose(args) {
    var comp = resolveComp(args);
    var indices = asArray(args.layerIndices);
    if (indices.length === 0) throw new Error("layerIndices must not be empty");
    if (args.dryRun) return dryRunResult("composition.precompose", { composition: compSummary(comp), layerIndices: indices, name: args.name });
    var precomp = comp.layers.precompose(indices, args.name, args.moveAllAttributes !== false);
    return compSummary(precomp);
}

function applyTextStyle(layer, args) {
    var source = layer.property("ADBE Text Properties").property("ADBE Text Document");
    var document = source.value;
    if (args.text !== undefined) document.text = String(args.text);
    if (args.font !== undefined) document.font = args.font;
    if (args.fontSize !== undefined) document.fontSize = Number(args.fontSize);
    if (args.fillColor !== undefined) {
        document.applyFill = true;
        document.fillColor = args.fillColor;
    }
    if (args.strokeColor !== undefined) {
        document.applyStroke = true;
        document.strokeColor = args.strokeColor;
        if (args.strokeWidth !== undefined) document.strokeWidth = Number(args.strokeWidth);
    }
    source.setValue(document);
}

function createShapeLayer(comp, args) {
    var layer = comp.layers.addShape();
    var root = layer.property("ADBE Root Vectors Group");
    var group = root.addProperty("ADBE Vector Group");
    var contents = group.property("ADBE Vectors Group");
    var shapeType = args.shapeType || "rectangle";
    var pathProperty;
    if (shapeType === "ellipse") {
        pathProperty = contents.addProperty("ADBE Vector Shape - Ellipse");
    } else if (shapeType === "star" || shapeType === "polygon") {
        pathProperty = contents.addProperty("ADBE Vector Shape - Star");
        pathProperty.property("ADBE Vector Star Type").setValue(shapeType === "polygon" ? 1 : 2);
        pathProperty.property("ADBE Vector Star Points").setValue(finiteNumber(args.points, 5));
        pathProperty.property("ADBE Vector Star Outer Radius").setValue(finiteNumber(args.radius, 100));
    } else {
        pathProperty = contents.addProperty("ADBE Vector Shape - Rect");
    }
    if (args.size && pathProperty.property("ADBE Vector Rect Size")) {
        pathProperty.property("ADBE Vector Rect Size").setValue(args.size);
    }
    if (args.size && pathProperty.property("ADBE Vector Ellipse Size")) {
        pathProperty.property("ADBE Vector Ellipse Size").setValue(args.size);
    }
    if (args.fillColor !== false) {
        var fill = contents.addProperty("ADBE Vector Graphic - Fill");
        fill.property("ADBE Vector Fill Color").setValue(args.fillColor || [1, 1, 1]);
    }
    if (finiteNumber(args.strokeWidth, 0) > 0) {
        var stroke = contents.addProperty("ADBE Vector Graphic - Stroke");
        stroke.property("ADBE Vector Stroke Color").setValue(args.strokeColor || [0, 0, 0]);
        stroke.property("ADBE Vector Stroke Width").setValue(Number(args.strokeWidth));
    }
    return layer;
}

function layerCreate(args) {
    var comp = resolveComp(args);
    var type = String(args.type).toLowerCase();
    var name = args.name || ("MCP " + type);
    var duration = finiteNumber(args.duration, comp.duration);
    var layer;
    if (type === "text") {
        layer = comp.layers.addText(args.text || "Text");
        applyTextStyle(layer, args);
    } else if (type === "shape") {
        layer = createShapeLayer(comp, args);
    } else if (type === "solid" || type === "adjustment") {
        layer = comp.layers.addSolid(args.color || [1, 1, 1], name, Number(args.width || comp.width), Number(args.height || comp.height), finiteNumber(args.pixelAspect, 1), duration);
        if (type === "adjustment") layer.adjustmentLayer = true;
    } else if (type === "null") {
        layer = comp.layers.addNull(duration);
    } else if (type === "camera") {
        layer = comp.layers.addCamera(name, args.center || [comp.width / 2, comp.height / 2]);
        if (args.zoom !== undefined) layer.property("ADBE Camera Options Group").property("ADBE Camera Zoom").setValue(Number(args.zoom));
    } else if (type === "light") {
        layer = comp.layers.addLight(name, args.center || [comp.width / 2, comp.height / 2]);
        if (args.lightType && LightType[String(args.lightType).toUpperCase()]) layer.lightType = LightType[String(args.lightType).toUpperCase()];
    } else if (type === "footage" || type === "audio" || type === "composition") {
        var source = resolveItem(args.item || args.source);
        if (type === "composition" && !(source instanceof CompItem)) throw new Error("composition layer requires a CompItem source");
        if ((type === "footage" || type === "audio") && !(source instanceof FootageItem)) throw new Error(type + " layer requires a FootageItem source");
        layer = comp.layers.add(source, duration);
    } else {
        throw new Error("Unsupported layer type: " + type);
    }
    layer.name = name;
    if (args.startTime !== undefined) layer.startTime = Number(args.startTime);
    if (args.inPoint !== undefined) layer.inPoint = Number(args.inPoint);
    if (args.outPoint !== undefined) layer.outPoint = Number(args.outPoint);
    if (args.position !== undefined) layer.property("ADBE Transform Group").property("ADBE Position").setValue(args.position);
    return layerSummary(layer);
}

function layerList(args) {
    var comp = resolveComp(args);
    var layers = [];
    for (var i = 1; i <= comp.numLayers; i++) layers.push(layerSummary(comp.layer(i)));
    return { composition: compSummary(comp), layers: layers };
}

function layerGet(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var summary = layerSummary(layer);
    summary.transform = propertySummary(layer.property("ADBE Transform Group"), 0, 2);
    return summary;
}

function blendModeByName(name) {
    var key = String(name || "normal").toUpperCase().replace(/[ -]/g, "_");
    if (BlendMode[key] === undefined) throw new Error("Unknown blend mode: " + name);
    return BlendMode[key];
}

function setTransformValues(layer, transform) {
    var group = layer.property("ADBE Transform Group");
    var fields = {
        anchorPoint: "ADBE Anchor Point",
        position: "ADBE Position",
        scale: "ADBE Scale",
        orientation: "ADBE Orientation",
        rotation: "ADBE Rotate Z",
        xRotation: "ADBE Rotate X",
        yRotation: "ADBE Rotate Y",
        opacity: "ADBE Opacity"
    };
    for (var key in fields) {
        if (transform[key] !== undefined && group.property(fields[key])) group.property(fields[key]).setValue(transform[key]);
    }
}

function layerUpdate(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var scalarFields = ["name", "enabled", "locked", "shy", "solo", "threeDLayer", "adjustmentLayer", "startTime", "inPoint", "outPoint", "stretch"];
    for (var i = 0; i < scalarFields.length; i++) {
        var field = scalarFields[i];
        if (args[field] !== undefined) layer[field] = args[field];
    }
    if (args.blendMode !== undefined) layer.blendingMode = blendModeByName(args.blendMode);
    if (args.transform) setTransformValues(layer, args.transform);
    return layerSummary(layer);
}

function layerDuplicate(args) {
    var comp = resolveComp(args);
    var duplicate = resolveLayer(comp, args).duplicate();
    if (args.newName) duplicate.name = args.newName;
    return layerSummary(duplicate);
}

function layerRemove(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var summary = layerSummary(layer);
    if (args.dryRun) return dryRunResult("layer.remove", summary);
    layer.remove();
    return { removed: true, layer: summary };
}

function layerReorder(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var placement = args.placement;
    if (args.dryRun) return dryRunResult("layer.reorder", { layer: layerSummary(layer), placement: placement });
    if (placement === "beginning") layer.moveToBeginning();
    else if (placement === "end") layer.moveToEnd();
    else if (placement === "before") layer.moveBefore(resolveLayer(comp, { layer: args.relativeTo }));
    else if (placement === "after") layer.moveAfter(resolveLayer(comp, { layer: args.relativeTo }));
    else throw new Error("placement must be beginning, end, before, or after");
    return layerSummary(layer);
}

function layerParent(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    if (args.parent && args.parent.none) layer.parent = null;
    else layer.parent = resolveLayer(comp, { layer: args.parent });
    return layerSummary(layer);
}

function matteTypeByName(name) {
    var key = String(name).toUpperCase().replace(/[ -]/g, "_");
    var aliases = {
        ALPHA: "ALPHA",
        ALPHA_INVERTED: "ALPHA_INVERTED",
        LUMA: "LUMA",
        LUMA_INVERTED: "LUMA_INVERTED",
        NONE: "NO_TRACK_MATTE"
    };
    var resolved = aliases[key] || key;
    if (TrackMatteType[resolved] === undefined) throw new Error("Unknown track matte type: " + name);
    return TrackMatteType[resolved];
}

function layerSetMatte(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var matte = resolveLayer(comp, { layer: args.matteLayer });
    var type = matteTypeByName(args.type);
    if (layer.setTrackMatte) layer.setTrackMatte(matte, type);
    else {
        matte.moveBefore(layer);
        layer.trackMatteType = type;
    }
    return { layer: layerSummary(layer), matte: layerSummary(matte), type: args.type };
}

function propertyGet(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    return propertySummary(resolveProperty(layer, args), 0, 0);
}

function propertySet(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var property = resolveProperty(layer, args);
    property.setValue(args.value);
    return propertySummary(property, 0, 0);
}

function propertyListTree(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var maxDepth = Math.max(1, Math.min(Number(args.maxDepth || 3), 6));
    if (args.propertyPath && args.propertyPath.length) return propertySummary(resolveProperty(layer, args), 0, maxDepth);
    return propertySummary(layer, 0, maxDepth);
}

function animationSetKeyframe(args) {
    var comp = resolveComp(args);
    var property = resolveProperty(resolveLayer(comp, args), args);
    property.setValueAtTime(Number(args.time), args.value);
    return { time: Number(args.time), value: serializeValue(property.valueAtTime(Number(args.time), false)), numKeys: property.numKeys };
}

function animationSetKeyframes(args) {
    var comp = resolveComp(args);
    var property = resolveProperty(resolveLayer(comp, args), args);
    var keyframes = asArray(args.keyframes);
    var previousTime = -Infinity;
    for (var i = 0; i < keyframes.length; i++) {
        var time = Number(keyframes[i].time);
        if (!isFinite(time) || time < previousTime) throw new Error("keyframes must have finite monotonic times");
        previousTime = time;
    }
    for (var j = 0; j < keyframes.length; j++) property.setValueAtTime(Number(keyframes[j].time), keyframes[j].value);
    return { added: keyframes.length, numKeys: property.numKeys };
}

function animationRemoveKeyframe(args) {
    var comp = resolveComp(args);
    var property = resolveProperty(resolveLayer(comp, args), args);
    var keyIndex = Number(args.keyIndex);
    if (keyIndex < 1 || keyIndex > property.numKeys) throw new Error("keyIndex is outside the property key range");
    if (args.dryRun) return dryRunResult("animation.remove_keyframe", { property: propertySummary(property, 0, 0), keyIndex: keyIndex });
    property.removeKey(keyIndex);
    return { removed: keyIndex, numKeys: property.numKeys };
}

function animationClearKeyframes(args) {
    var comp = resolveComp(args);
    var property = resolveProperty(resolveLayer(comp, args), args);
    var count = property.numKeys;
    if (args.dryRun) return dryRunResult("animation.clear_keyframes", { property: propertySummary(property, 0, 0), keyframes: count });
    for (var i = property.numKeys; i >= 1; i--) property.removeKey(i);
    return { removed: count, numKeys: property.numKeys };
}

function propertyFromReference(reference) {
    var comp = resolveComp(reference);
    var layer = resolveLayer(comp, reference);
    return resolveProperty(layer, reference);
}

function copyInterpolation(source, sourceKey, target, targetKey) {
    try {
        target.setInterpolationTypeAtKey(targetKey, source.keyInInterpolationType(sourceKey), source.keyOutInterpolationType(sourceKey));
    } catch (interpolationError) {}
    try {
        target.setTemporalEaseAtKey(targetKey, source.keyInTemporalEase(sourceKey), source.keyOutTemporalEase(sourceKey));
    } catch (easeError) {}
    try {
        target.setSpatialTangentsAtKey(targetKey, source.keyInSpatialTangent(sourceKey), source.keyOutSpatialTangent(sourceKey));
    } catch (spatialError) {}
}

function animationCopyKeyframes(args) {
    var source = propertyFromReference(args.source);
    var target = propertyFromReference(args.target);
    var offset = finiteNumber(args.timeOffset, 0);
    var copied = 0;
    for (var i = 1; i <= source.numKeys; i++) {
        var targetTime = source.keyTime(i) + offset;
        target.setValueAtTime(targetTime, source.keyValue(i));
        var targetKey = target.nearestKeyIndex(targetTime);
        copyInterpolation(source, i, target, targetKey);
        copied++;
    }
    return { copied: copied, targetNumKeys: target.numKeys, timeOffset: offset };
}

function interpolationType(name) {
    var key = String(name || "bezier").toUpperCase();
    if (KeyframeInterpolationType[key] === undefined) throw new Error("Unknown interpolation type: " + name);
    return KeyframeInterpolationType[key];
}

function animationSetInterpolation(args) {
    var property = propertyFromReference(args);
    var keyIndex = Number(args.keyIndex);
    property.setInterpolationTypeAtKey(keyIndex, interpolationType(args.inType), interpolationType(args.outType || args.inType));
    return { keyIndex: keyIndex, inType: args.inType, outType: args.outType || args.inType };
}

function easeValues(values) {
    var source = values instanceof Array ? values : [values];
    var result = [];
    for (var i = 0; i < source.length; i++) {
        var item = typeof source[i] === "object" ? source[i] : { influence: source[i], speed: 0 };
        result.push(new KeyframeEase(finiteNumber(item.speed, 0), Math.max(0.1, Math.min(finiteNumber(item.influence, 33.333), 100))));
    }
    return result;
}

function animationSetEase(args) {
    var property = propertyFromReference(args);
    var keyIndex = Number(args.keyIndex);
    property.setTemporalEaseAtKey(keyIndex, easeValues(args.easeIn), easeValues(args.easeOut));
    return { keyIndex: keyIndex, easeIn: args.easeIn, easeOut: args.easeOut };
}

function animationSetSpatialTangents(args) {
    var property = propertyFromReference(args);
    property.setSpatialTangentsAtKey(Number(args.keyIndex), args.inTangent, args.outTangent);
    return { keyIndex: Number(args.keyIndex), inTangent: args.inTangent, outTangent: args.outTangent };
}

function animationSetExpression(args) {
    var property = propertyFromReference(args);
    if (!property.canSetExpression) throw new Error("Selected property cannot accept expressions");
    property.expression = String(args.expression);
    property.expressionEnabled = args.enabled !== false && String(args.expression).length > 0;
    return { expression: property.expression, enabled: property.expressionEnabled, error: property.expressionError || null };
}

function animationTimeRemap(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    if (!(layer instanceof AVLayer)) throw new Error("Time remap is available only on AV layers");
    layer.timeRemapEnabled = Boolean(args.enabled);
    return { layer: layerSummary(layer), enabled: layer.timeRemapEnabled };
}

function effectGroup(layer) {
    var group = layer.property("ADBE Effect Parade");
    if (!group) throw new Error("Selected layer does not support effects");
    return group;
}

function resolveEffect(layer, reference) {
    var group = effectGroup(layer);
    var ref = reference;
    if (typeof ref === "object") ref = ref.index !== undefined ? ref.index : (ref.name || ref.matchName);
    if (typeof ref === "number") {
        var indexed = group.property(Number(ref));
        if (indexed) return indexed;
    }
    for (var i = 1; i <= group.numProperties; i++) {
        var effect = group.property(i);
        if (effect.name === ref || effect.matchName === ref) return effect;
    }
    throw new Error("Effect could not be resolved: " + ref);
}

function effectSummary(effect) {
    return { index: effect.propertyIndex, name: effect.name, matchName: effect.matchName, enabled: effect.enabled };
}

function effectList(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var group = effectGroup(layer);
    var effects = [];
    for (var i = 1; i <= group.numProperties; i++) effects.push(effectSummary(group.property(i)));
    return { layer: layerSummary(layer), effects: effects };
}

function effectCatalog(args) {
    return {
        effects: [
            { name: "Gaussian Blur", matchName: "ADBE Gaussian Blur 2" },
            { name: "Directional Blur", matchName: "ADBE Motion Blur" },
            { name: "Brightness & Contrast", matchName: "ADBE Brightness & Contrast 2" },
            { name: "Hue/Saturation", matchName: "ADBE HUE SATURATION" },
            { name: "Glow", matchName: "ADBE Glo2" },
            { name: "Drop Shadow", matchName: "ADBE Drop Shadow" },
            { name: "Tint", matchName: "ADBE Tint" },
            { name: "Levels", matchName: "ADBE Pro Levels2" },
            { name: "Curves", matchName: "ADBE CurvesCustom" },
            { name: "Fractal Noise", matchName: "ADBE Fractal Noise" }
        ]
    };
}

function resolveEffectParameter(effect, reference) {
    if (typeof reference === "number") return effect.property(Number(reference));
    var direct = effect.property(reference);
    if (direct) return direct;
    for (var i = 1; i <= effect.numProperties; i++) {
        var property = effect.property(i);
        if (property.name === reference || property.matchName === reference) return property;
    }
    throw new Error("Effect parameter could not be resolved: " + reference);
}

function applyEffectSettings(effect, settings) {
    if (!settings) return;
    for (var key in settings) {
        if (!settings.hasOwnProperty(key)) continue;
        var property = resolveEffectParameter(effect, key);
        property.setValue(settings[key]);
    }
}

function effectApply(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var group = effectGroup(layer);
    if (!group.canAddProperty(args.matchName)) throw new Error("Effect is unavailable: " + args.matchName);
    var effect = group.addProperty(args.matchName);
    if (args.name) effect.name = args.name;
    applyEffectSettings(effect, args.settings);
    return effectSummary(effect);
}

function effectRemove(args) {
    var comp = resolveComp(args);
    var effect = resolveEffect(resolveLayer(comp, args), args.effect);
    var summary = effectSummary(effect);
    if (args.dryRun) return dryRunResult("effect.remove", summary);
    effect.remove();
    return { removed: true, effect: summary };
}

function effectReorder(args) {
    var comp = resolveComp(args);
    var effect = resolveEffect(resolveLayer(comp, args), args.effect);
    if (args.dryRun) return dryRunResult("effect.reorder", { effect: effectSummary(effect), index: args.index });
    effect.moveTo(Number(args.index));
    return effectSummary(effect);
}

function effectGetParameters(args) {
    var comp = resolveComp(args);
    var effect = resolveEffect(resolveLayer(comp, args), args.effect);
    var parameters = [];
    for (var i = 1; i <= effect.numProperties; i++) parameters.push(propertySummary(effect.property(i), 0, 1));
    return { effect: effectSummary(effect), parameters: parameters };
}

function effectSetParameter(args) {
    var comp = resolveComp(args);
    var effect = resolveEffect(resolveLayer(comp, args), args.effect);
    var property = resolveEffectParameter(effect, args.parameter);
    property.setValue(args.value);
    return propertySummary(property, 0, 0);
}

function effectSetParameterKeyframe(args) {
    var comp = resolveComp(args);
    var effect = resolveEffect(resolveLayer(comp, args), args.effect);
    var property = resolveEffectParameter(effect, args.parameter);
    property.setValueAtTime(Number(args.time), args.value);
    return { effect: effectSummary(effect), parameter: property.name, time: Number(args.time), numKeys: property.numKeys };
}

function effectApplyPreset(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var file = new File(args.path);
    if (!file.exists) throw new Error("Preset does not exist: " + file.fsName);
    layer.applyPreset(file);
    return { applied: true, path: file.fsName, layer: layerSummary(layer) };
}

function templateSteps(name) {
    var templates = {
        "gaussian-blur": [{ matchName: "ADBE Gaussian Blur 2", settings: { "ADBE Gaussian Blur 2-0001": 25 } }],
        "directional-blur": [{ matchName: "ADBE Motion Blur", settings: {} }],
        "brightness-contrast": [{ matchName: "ADBE Brightness & Contrast 2", settings: {} }],
        "glow": [{ matchName: "ADBE Glo2", settings: {} }],
        "drop-shadow": [{ matchName: "ADBE Drop Shadow", settings: {} }],
        "text-pop": [{ matchName: "ADBE Glo2", settings: {} }, { matchName: "ADBE Drop Shadow", settings: {} }],
        "cinematic-look": [{ matchName: "ADBE Pro Levels2", settings: {} }, { matchName: "ADBE HUE SATURATION", settings: {} }]
    };
    if (!templates[name]) throw new Error("Unknown effect template: " + name);
    return templates[name];
}

function effectApplyTemplate(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var group = effectGroup(layer);
    var steps = templateSteps(args.templateName);
    var applied = [];
    for (var i = 0; i < steps.length; i++) {
        if (!group.canAddProperty(steps[i].matchName)) throw new Error("Template effect is unavailable: " + steps[i].matchName);
        var effect = group.addProperty(steps[i].matchName);
        applyEffectSettings(effect, steps[i].settings);
        if (args.settings && args.settings[i]) applyEffectSettings(effect, args.settings[i]);
        applied.push(effectSummary(effect));
    }
    return { templateName: args.templateName, applied: applied };
}

function maskGroup(layer) {
    var group = layer.property("ADBE Mask Parade");
    if (!group) throw new Error("Selected layer does not support masks");
    return group;
}

function resolveMask(layer, reference) {
    var group = maskGroup(layer);
    if (typeof reference === "number") return group.property(Number(reference));
    if (typeof reference === "object") reference = reference.index !== undefined ? reference.index : reference.name;
    var direct = group.property(reference);
    if (direct) return direct;
    throw new Error("Mask could not be resolved: " + reference);
}

function maskMode(name) {
    var key = String(name || "add").toUpperCase();
    if (MaskMode[key] === undefined) throw new Error("Unknown mask mode: " + name);
    return MaskMode[key];
}

function shapeFromInput(input) {
    var shape = new Shape();
    shape.vertices = asArray(input.vertices);
    shape.inTangents = input.inTangents || [];
    shape.outTangents = input.outTangents || [];
    shape.closed = input.closed !== false;
    return shape;
}

function maskSummary(mask) {
    return {
        index: mask.propertyIndex,
        name: mask.name,
        mode: mask.maskMode,
        inverted: mask.inverted,
        locked: mask.locked,
        path: serializeValue(mask.property("ADBE Mask Shape").value)
    };
}

function maskList(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var group = maskGroup(layer);
    var masks = [];
    for (var i = 1; i <= group.numProperties; i++) masks.push(maskSummary(group.property(i)));
    return { layer: layerSummary(layer), masks: masks };
}

function applyMaskInput(mask, args) {
    if (args.name !== undefined) mask.name = args.name;
    if (args.mode !== undefined) mask.maskMode = maskMode(args.mode);
    if (args.inverted !== undefined) mask.inverted = Boolean(args.inverted);
    if (args.locked !== undefined) mask.locked = Boolean(args.locked);
    if (args.shape) mask.property("ADBE Mask Shape").setValue(shapeFromInput(args.shape));
    if (args.opacity !== undefined) mask.property("ADBE Mask Opacity").setValue(Number(args.opacity));
    if (args.feather !== undefined) mask.property("ADBE Mask Feather").setValue(args.feather);
    if (args.expansion !== undefined) mask.property("ADBE Mask Offset").setValue(Number(args.expansion));
}

function maskCreate(args) {
    var comp = resolveComp(args);
    var layer = resolveLayer(comp, args);
    var mask = maskGroup(layer).addProperty("ADBE Mask Atom");
    applyMaskInput(mask, args);
    return maskSummary(mask);
}

function maskUpdate(args) {
    var comp = resolveComp(args);
    var mask = resolveMask(resolveLayer(comp, args), args.mask);
    applyMaskInput(mask, args);
    return maskSummary(mask);
}

function maskRemove(args) {
    var comp = resolveComp(args);
    var mask = resolveMask(resolveLayer(comp, args), args.mask);
    var summary = maskSummary(mask);
    if (args.dryRun) return dryRunResult("mask.remove", summary);
    mask.remove();
    return { removed: true, mask: summary };
}

function markerProperty(args) {
    var comp = resolveComp(args);
    if (args.layer || args.layerIndex || args.layerId || args.layerName) return resolveLayer(comp, args).property("ADBE Marker");
    return comp.markerProperty;
}

function markerValueFromArgs(args, existing) {
    var marker = new MarkerValue(args.comment !== undefined ? String(args.comment) : (existing ? existing.comment : ""));
    marker.chapter = args.chapter !== undefined ? args.chapter : (existing ? existing.chapter : "");
    marker.url = args.url !== undefined ? args.url : (existing ? existing.url : "");
    marker.frameTarget = args.frameTarget !== undefined ? args.frameTarget : (existing ? existing.frameTarget : "");
    marker.cuePointName = args.cuePointName !== undefined ? args.cuePointName : (existing ? existing.cuePointName : "");
    marker.duration = args.duration !== undefined ? Number(args.duration) : (existing ? existing.duration : 0);
    if (args.label !== undefined) marker.label = Number(args.label);
    else if (existing) marker.label = existing.label;
    if (args.protectedRegion !== undefined) marker.protectedRegion = Boolean(args.protectedRegion);
    else if (existing) marker.protectedRegion = existing.protectedRegion;
    if (args.parameters) marker.setParameters(args.parameters);
    else if (existing) marker.setParameters(existing.getParameters());
    return marker;
}

function markerSummary(property, index) {
    var value = property.keyValue(index);
    return {
        keyIndex: index,
        time: property.keyTime(index),
        comment: value.comment,
        chapter: value.chapter,
        url: value.url,
        frameTarget: value.frameTarget,
        cuePointName: value.cuePointName,
        duration: value.duration,
        label: value.label,
        protectedRegion: value.protectedRegion,
        parameters: value.getParameters()
    };
}

function markerList(args) {
    var property = markerProperty(args);
    var markers = [];
    for (var i = 1; i <= property.numKeys; i++) markers.push(markerSummary(property, i));
    return { markers: markers };
}

function markerAdd(args) {
    var property = markerProperty(args);
    property.setValueAtTime(Number(args.time), markerValueFromArgs(args));
    var index = property.nearestKeyIndex(Number(args.time));
    return markerSummary(property, index);
}

function markerUpdate(args) {
    var property = markerProperty(args);
    var keyIndex = Number(args.keyIndex);
    var time = args.time !== undefined ? Number(args.time) : property.keyTime(keyIndex);
    var existing = property.keyValue(keyIndex);
    property.removeKey(keyIndex);
    property.setValueAtTime(time, markerValueFromArgs(args, existing));
    return markerSummary(property, property.nearestKeyIndex(time));
}

function markerRemove(args) {
    var property = markerProperty(args);
    var keyIndex = Number(args.keyIndex);
    var summary = markerSummary(property, keyIndex);
    if (args.dryRun) return dryRunResult("marker.remove", summary);
    property.removeKey(keyIndex);
    return { removed: true, marker: summary };
}

function renderQueueItemSummary(item, index) {
    return {
        index: index,
        composition: item.comp ? compSummary(item.comp) : null,
        status: String(item.status),
        render: item.render,
        timeSpanStart: item.timeSpanStart,
        timeSpanDuration: item.timeSpanDuration,
        outputModules: item.numOutputModules
    };
}

function renderQueue(args) {
    var queue = requireProject().renderQueue;
    var item = queue.items.add(resolveComp(args));
    if (args.timeSpanStart !== undefined) item.timeSpanStart = Number(args.timeSpanStart);
    if (args.timeSpanDuration !== undefined) item.timeSpanDuration = Number(args.timeSpanDuration);
    if (args.outputModuleTemplate) item.outputModule(1).applyTemplate(args.outputModuleTemplate);
    if (args.renderSettingsTemplate) item.applyTemplate(args.renderSettingsTemplate);
    if (args.outputPath) item.outputModule(1).file = new File(args.outputPath);
    return renderQueueItemSummary(item, queue.numItems);
}

function renderList(args) {
    var queue = requireProject().renderQueue;
    var items = [];
    for (var i = 1; i <= queue.numItems; i++) items.push(renderQueueItemSummary(queue.item(i), i));
    return { rendering: queue.rendering, items: items };
}

function renderRemove(args) {
    var queue = requireProject().renderQueue;
    var index = Number(args.itemIndex);
    var item = queue.item(index);
    if (!item) throw new Error("Render queue item does not exist: " + index);
    var summary = renderQueueItemSummary(item, index);
    if (args.dryRun) return dryRunResult("render.remove", summary);
    item.remove();
    return { removed: true, item: summary };
}

function renderStart(args) {
    requireProject().renderQueue.render();
    return renderList({});
}

function renderPause(args) {
    var queue = requireProject().renderQueue;
    queue.pauseRendering(Boolean(args.paused));
    return { paused: Boolean(args.paused), rendering: queue.rendering };
}

function renderStop(args) {
    var queue = requireProject().renderQueue;
    if (args.dryRun) return dryRunResult("render.stop", { rendering: queue.rendering });
    if (!queue.stopRendering) throw new Error("This After Effects version does not expose stopRendering");
    queue.stopRendering();
    return { stopped: true, rendering: queue.rendering };
}

function renderFrame(args) {
    var comp = resolveComp(args);
    var file = new File(args.path);
    var parent = file.parent;
    if (!parent.exists && !parent.create()) throw new Error("Unable to create frame output directory: " + parent.fsName);
    var time = finiteNumber(args.time, comp.time);
    comp.saveFrameToPng(time, file);
    if (!file.exists) throw new Error("After Effects did not create the PNG frame");
    return { path: file.fsName, time: time, composition: compSummary(comp) };
}

function batchRun(args) {
    var operations = asArray(args.operations);
    var results = [];
    app.beginUndoGroup(args.undoGroupName || "After Effects MCP Max batch");
    try {
        for (var i = 0; i < operations.length; i++) {
            if (operations[i].command === "batch.run") throw new Error("Nested batch.run is not allowed");
            try {
                results.push({ index: i, status: "success", data: dispatchMaxCommand(operations[i].command, operations[i].input || {}) });
            } catch (operationError) {
                results.push({ index: i, status: "error", error: operationError.toString() });
                if (args.stopOnError !== false) throw operationError;
            }
        }
    } finally {
        app.endUndoGroup();
    }
    return { operations: operations.length, results: results };
}

function scriptExecute(args) {
    if (args.confirmation !== "I_UNDERSTAND_THIS_RUNS_IN_AFTER_EFFECTS") throw new Error("Raw script confirmation is invalid");
    if (!args.reason || String(args.reason).length === 0) throw new Error("Raw script reason is required");
    if (args.dryRun) return dryRunResult("script.execute", { reason: args.reason, scriptLength: String(args.script).length });
    return { reason: args.reason, result: serializeValue(eval(String(args.script))) };
}

function healthPing(args) {
    var project = app.project;
    return {
        protocolVersion: 2,
        panelVersion: AE_MCP_MAX_VERSION,
        afterEffectsVersion: app.version,
        projectName: project && project.file ? project.file.name : "Untitled Project",
        activeComposition: project && project.activeItem instanceof CompItem ? compSummary(project.activeItem) : null,
        checkedAt: isoTimestamp()
    };
}

function dispatchMaxCommand(command, args) {
    switch (command) {
        case "health.ping": return healthPing(args);
        case "project.info": return projectInfo(args);
        case "project.new": return projectNew(args);
        case "project.open": return projectOpen(args);
        case "project.save": return projectSave(args);
        case "project.save_as": return projectSaveAs(args);
        case "project.close": return projectClose(args);
        case "assets.list": return assetsList(args);
        case "assets.import": return assetsImport(args);
        case "assets.create_folder": return assetsCreateFolder(args);
        case "assets.relink": return assetsReplace(args, "assets.relink");
        case "assets.replace": return assetsReplace(args);
        case "assets.set_proxy": return assetsSetProxy(args);
        case "assets.clear_proxy": return assetsClearProxy(args);
        case "composition.list": return compositionList(args);
        case "composition.get": return compSummary(resolveComp(args));
        case "composition.create": return compositionCreate(args);
        case "composition.update": return compositionUpdate(args);
        case "composition.duplicate": return compositionDuplicate(args);
        case "composition.remove": return compositionRemove(args);
        case "composition.set_active": return compositionSetActive(args);
        case "composition.precompose": return compositionPrecompose(args);
        case "layer.list": return layerList(args);
        case "layer.get": return layerGet(args);
        case "layer.create": return layerCreate(args);
        case "layer.update": return layerUpdate(args);
        case "layer.duplicate": return layerDuplicate(args);
        case "layer.remove": return layerRemove(args);
        case "layer.reorder": return layerReorder(args);
        case "layer.parent": return layerParent(args);
        case "layer.set_matte": return layerSetMatte(args);
        case "property.get": return propertyGet(args);
        case "property.set": return propertySet(args);
        case "property.list_tree": return propertyListTree(args);
        case "animation.set_keyframe": return animationSetKeyframe(args);
        case "animation.set_keyframes": return animationSetKeyframes(args);
        case "animation.remove_keyframe": return animationRemoveKeyframe(args);
        case "animation.clear_keyframes": return animationClearKeyframes(args);
        case "animation.copy_keyframes": return animationCopyKeyframes(args);
        case "animation.set_interpolation": return animationSetInterpolation(args);
        case "animation.set_ease": return animationSetEase(args);
        case "animation.set_spatial_tangents": return animationSetSpatialTangents(args);
        case "animation.set_expression": return animationSetExpression(args);
        case "animation.time_remap": return animationTimeRemap(args);
        case "effect.list": return effectList(args);
        case "effect.catalog": return effectCatalog(args);
        case "effect.apply": return effectApply(args);
        case "effect.remove": return effectRemove(args);
        case "effect.reorder": return effectReorder(args);
        case "effect.get_parameters": return effectGetParameters(args);
        case "effect.set_parameter": return effectSetParameter(args);
        case "effect.set_parameter_keyframe": return effectSetParameterKeyframe(args);
        case "effect.apply_preset": return effectApplyPreset(args);
        case "effect.apply_template": return effectApplyTemplate(args);
        case "mask.list": return maskList(args);
        case "mask.create": return maskCreate(args);
        case "mask.update": return maskUpdate(args);
        case "mask.remove": return maskRemove(args);
        case "marker.list": return markerList(args);
        case "marker.add": return markerAdd(args);
        case "marker.update": return markerUpdate(args);
        case "marker.remove": return markerRemove(args);
        case "render.queue": return renderQueue(args);
        case "render.list": return renderList(args);
        case "render.remove": return renderRemove(args);
        case "render.start": return renderStart(args);
        case "render.pause": return renderPause(args);
        case "render.stop": return renderStop(args);
        case "render.render_frame": return renderFrame(args);
        case "batch.run": return batchRun(args);
        case "script.execute": return scriptExecute(args);
        default: throw new Error("Unknown Max bridge command: " + command);
    }
}

function maxErrorDetails(error) {
    return {
        message: error && error.toString ? error.toString() : String(error),
        line: error && error.line ? error.line : null,
        fileName: error && error.fileName ? error.fileName : null
    };
}

function executeMaxEnvelope(commandData) {
    var startedAt = isoTimestamp();
    var requestId = commandData.requestId;
    var command = commandData.command;
    var status = "completed";

    if (!requestId || !command) {
        throw new Error("Protocol V2 commands require requestId and command");
    }

    logMax("Running " + command + " (" + requestId + ")");
    if (aeMcpMaxStatus) aeMcpMaxStatus.text = "Running: " + command;
    if (aeMcpMaxPanel) aeMcpMaxPanel.update();

    try {
        var data = dispatchMaxCommand(command, commandData.args || {});
        writeResultAtomically({
            protocolVersion: 2,
            requestId: requestId,
            command: command,
            status: "success",
            startedAt: startedAt,
            completedAt: isoTimestamp(),
            data: data
        });
        logMax("Completed " + command + " (" + requestId + ")");
        if (aeMcpMaxStatus) aeMcpMaxStatus.text = "Completed: " + command;
    } catch (commandError) {
        status = "error";
        try {
            writeResultAtomically({
                protocolVersion: 2,
                requestId: requestId,
                command: command,
                status: "error",
                startedAt: startedAt,
                completedAt: isoTimestamp(),
                error: maxErrorDetails(commandError)
            });
        } catch (resultWriteError) {
            logMax("Could not publish error result: " + resultWriteError.toString());
        }
        logMax("Failed " + command + ": " + commandError.toString());
        if (aeMcpMaxStatus) aeMcpMaxStatus.text = "Failed: " + command;
    }

    try {
        updateCommandStatus(commandData, status);
    } catch (statusError) {
        logMax("Status update skipped: " + statusError.toString());
    }
}

function aeMcpMaxCheckForCommands(force) {
    if ((!force && aeMcpMaxAutoRun && !aeMcpMaxAutoRun.value) || aeMcpMaxChecking) return;
    aeMcpMaxChecking = true;

    try {
        var commandData = readJsonFile(commandFilePath());
        if (!commandData || commandData.status !== "pending") return;
        if (!commandData.requestId) throw new Error("Ignored command without a requestId");
        if (commandData.requestId === lastHandledRequestId) return;

        updateCommandStatus(commandData, "running");
        lastHandledRequestId = commandData.requestId;
        executeMaxEnvelope(commandData);
    } catch (checkError) {
        logMax("Command check failed: " + checkError.toString());
        if (aeMcpMaxStatus) aeMcpMaxStatus.text = "Bridge error: " + checkError.toString();
    } finally {
        aeMcpMaxChecking = false;
    }
}

function buildMaxPanel() {
    var panel = new Window("palette", "After Effects MCP Max", undefined, { resizeable: true });
    panel.orientation = "column";
    panel.alignChildren = ["fill", "top"];
    panel.spacing = 8;
    panel.margins = 14;
    panel.minimumSize = [420, 280];

    var title = panel.add("statictext", undefined, "MCP Max Bridge v" + AE_MCP_MAX_VERSION);
    title.alignment = ["fill", "top"];

    aeMcpMaxStatus = panel.add("statictext", undefined, "Starting bridge...");
    aeMcpMaxStatus.alignment = ["fill", "top"];

    var options = panel.add("group");
    options.orientation = "row";
    options.alignChildren = ["left", "center"];
    aeMcpMaxAutoRun = options.add("checkbox", undefined, "Auto-run commands");
    aeMcpMaxAutoRun.value = true;
    var checkButton = options.add("button", undefined, "Check now");

    var logPanel = panel.add("panel", undefined, "Command log");
    logPanel.orientation = "column";
    logPanel.alignChildren = ["fill", "fill"];
    logPanel.alignment = ["fill", "fill"];
    aeMcpMaxLog = logPanel.add("edittext", undefined, "", { multiline: true, readonly: true, scrolling: true });
    aeMcpMaxLog.alignment = ["fill", "fill"];
    aeMcpMaxLog.preferredSize = [390, 190];

    checkButton.onClick = function () {
        aeMcpMaxCheckForCommands(true);
    };
    panel.onResizing = panel.onResize = function () {
        this.layout.resize();
    };
    panel.onClose = function () {
        if (aeMcpMaxTaskId) {
            try { app.cancelTask(aeMcpMaxTaskId); } catch (cancelError) {}
            aeMcpMaxTaskId = 0;
        }
        return true;
    };
    return panel;
}

if (aeMcpMaxTaskId) {
    try { app.cancelTask(aeMcpMaxTaskId); } catch (previousTaskError) {}
    aeMcpMaxTaskId = 0;
}

aeMcpMaxPanel = buildMaxPanel();
logMax("Max bridge ready");
logMax("Command file: " + commandFilePath());
aeMcpMaxStatus.text = "Ready - Auto-run ON";
aeMcpMaxTaskId = app.scheduleTask("aeMcpMaxCheckForCommands(false)", 500, true);
aeMcpMaxPanel.center();
aeMcpMaxPanel.show();
