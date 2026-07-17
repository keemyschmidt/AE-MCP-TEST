import path from "node:path";

export interface AfterEffectsInstallation {
  version: string;
  rootDirectory: string;
  panelsDirectory: string;
}

export interface ResolveInstallTargetOptions {
  platform?: NodeJS.Platform;
  target?: string;
  version?: string;
  exists?: (candidate: string) => boolean;
}

const SUPPORTED_VERSIONS = Object.freeze(
  Array.from({ length: 17 }, (_, index) => String(2035 - index)),
);

function platformPath(platform: NodeJS.Platform): typeof path.posix {
  return platform === "win32" ? path.win32 : path.posix;
}

function installationFor(
  platform: NodeJS.Platform,
  version: string,
): AfterEffectsInstallation | null {
  if (platform === "darwin") {
    const rootDirectory = `/Applications/Adobe After Effects ${version}`;
    return {
      version,
      rootDirectory,
      panelsDirectory: path.posix.join(
        rootDirectory,
        "Scripts",
        "ScriptUI Panels",
      ),
    };
  }
  if (platform === "win32") {
    const rootDirectory = path.win32.join(
      "C:\\Program Files\\Adobe",
      `Adobe After Effects ${version}`,
    );
    return {
      version,
      rootDirectory,
      panelsDirectory: path.win32.join(
        rootDirectory,
        "Support Files",
        "Scripts",
        "ScriptUI Panels",
      ),
    };
  }
  return null;
}

export function findAfterEffectsInstallations(
  platform: NodeJS.Platform = process.platform,
  exists: (candidate: string) => boolean,
): AfterEffectsInstallation[] {
  const installations: AfterEffectsInstallation[] = [];
  for (const version of SUPPORTED_VERSIONS) {
    const installation = installationFor(platform, version);
    if (installation && exists(installation.rootDirectory)) {
      installations.push(installation);
    }
  }
  return installations;
}

export function resolveInstallTarget(
  options: ResolveInstallTargetOptions,
): string {
  const platform = options.platform ?? process.platform;
  const pathApi = platformPath(platform);
  if (options.target) {
    return pathApi.resolve(options.target);
  }

  if (!options.exists) {
    throw new Error("Installation discovery requires an exists callback");
  }
  const installations = findAfterEffectsInstallations(platform, options.exists);
  const selected = options.version
    ? installations.find((item) => item.version === options.version)
    : installations[0];
  if (!selected) {
    const qualifier = options.version ? ` version ${options.version}` : "";
    throw new Error(
      `Could not find an Adobe After Effects${qualifier} installation; pass --target explicitly`,
    );
  }
  return selected.panelsDirectory;
}

export function joinForPlatform(
  platform: NodeJS.Platform,
  ...segments: string[]
): string {
  return platformPath(platform).join(...segments);
}
