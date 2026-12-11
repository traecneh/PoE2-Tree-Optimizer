import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { discoverPoe2Install, steamLibraryPaths } from "./discovery";

export type SteamBuild = {
  buildId: number;
  lastUpdated: number;
  installPath: string;
  bundleIndexPath: string;
};

export function readInstalledSteamBuild(steamRoot?: string): SteamBuild {
  const roots = steamRoot ? [resolve(steamRoot)] : defaultSteamRoots();
  const directManifest = steamRoot && existsSync(join(steamRoot, "steamapps", "appmanifest_2694490.acf"));
  const libraries = new Map(
    [...roots, ...(directManifest ? [] : steamLibraryPaths(roots))].map(path => [resolve(path).toLowerCase(), path]),
  );
  const manifests = [...libraries.values()]
    .map(library => join(library, "steamapps"))
    .filter(dir => existsSync(join(dir, "appmanifest_2694490.acf")));
  if (manifests.length === 0) {
    throw new Error("Steam app 2694490 was not found. Pass --steam-root with the Steam install or library directory.");
  }
  if (manifests.length > 1) {
    throw new Error("PoE2 is registered in multiple Steam libraries. Pass --steam-root with the library to review.");
  }

  const steamapps = manifests[0];
  const manifest = readFileSync(join(steamapps, "appmanifest_2694490.acf"), "utf8");
  const field = (name: string) => manifest.match(new RegExp(`^\\s*"${name}"\\s+"([^"]+)"`, "im"))?.[1];
  const buildId = Number(field("buildid"));
  const lastUpdated = Number(field("LastUpdated"));
  const installDir = field("installdir");
  if (!Number.isSafeInteger(buildId) || buildId < 1 || !installDir || installDir !== basename(installDir)) {
    throw new Error("Steam's PoE2 manifest has no valid installed build or install directory.");
  }
  const targetBuild = field("TargetBuildID");
  if (field("StateFlags") !== "4" || (targetBuild && Number(targetBuild) !== 0 && Number(targetBuild) !== buildId)) {
    throw new Error(`Steam build ${buildId} is not fully installed or has an update pending. Finish the update in Steam and rerun.`);
  }

  const install = discoverPoe2Install({ explicitPath: join(steamapps, "common", installDir) });
  if (!install.bundleIndexPath) throw new Error("The Steam installation has no Bundles2/_.index.bin.");
  return { buildId, lastUpdated, installPath: install.installPath, bundleIndexPath: install.bundleIndexPath };
}

export function readSteamPatch(build: SteamBuild): { version: string; source: string } | undefined {
  const tags = new Set<string>();
  for (const name of ["PathOfExileSteam.exe", "PathOfExile_x64Steam.exe"]) {
    const path = join(build.installPath, name);
    if (!existsSync(path)) continue;
    const contents = readFileSync(path).toString("latin1");
    // The executable also embeds bare tags/ strings for older base patches.
    for (const match of contents.matchAll(/\/tags\/(\d+\.\d+\.\d+[a-z]*)\0/g)) tags.add(match[1]);
  }
  if (tags.size === 1) return { version: [...tags][0], source: "installed Steam executable" };

  const logPath = join(build.installPath, "logs", "LatestClient.txt");
  if (!Number.isSafeInteger(build.lastUpdated) || build.lastUpdated <= 0 || !existsSync(logPath)) return;
  const log = readFileSync(logPath, "utf8");
  const startups = log.matchAll(
    /^(\d{4}\/\d{2}\/\d{2}) (\d{2}:\d{2}:\d{2}).*\bpoe2_production\/tags\/(\d+\.\d+\.\d+[a-z]*)\b/gm,
  );
  const startup = [...startups].at(-1);
  if (!startup) return;
  const startedAt = new Date(`${startup[1].replaceAll("/", "-")}T${startup[2]}`).getTime();
  if (startedAt >= build.lastUpdated * 1000) {
    return { version: startup[3], source: "client launched after the Steam update" };
  }
}

function defaultSteamRoots(): string[] {
  let registeredPath: string | undefined;
  if (process.platform === "win32") {
    try {
      const registry = execFileSync("reg.exe", ["query", "HKCU\\Software\\Valve\\Steam", "/v", "SteamPath"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      });
      registeredPath = registry.match(/SteamPath\s+REG_SZ\s+([^\r\n]+)/i)?.[1].trim();
    } catch {
      // Steam may have been installed by another user or may use a custom library.
    }
  }
  return [...(registeredPath ? [registeredPath] : []), "C:\\Program Files (x86)\\Steam", "C:\\Program Files\\Steam"];
}
