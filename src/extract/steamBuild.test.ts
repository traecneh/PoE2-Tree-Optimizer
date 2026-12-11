import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readInstalledSteamBuild, readSteamPatch } from "./steamBuild";

let root: string;
let library: string;
let install: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "steam-build-"));
  library = join(root, "Library");
  install = join(library, "steamapps", "common", "Path of Exile 2");
  mkdirSync(join(install, "Bundles2"), { recursive: true });
  mkdirSync(join(root, "steamapps"));
  writeFileSync(join(install, "Bundles2", "_.index.bin"), "");
  writeFileSync(join(root, "steamapps", "libraryfolders.vdf"), `"path" "${library.replaceAll("\\", "\\\\")}"`);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

function writeManifest(state = "4", target = "26744644") {
  const updated = new Date(2026, 10, 18, 12).getTime() / 1000;
  writeFileSync(join(library, "steamapps", "appmanifest_2694490.acf"), [
    '"appid" "2694490"',
    '"buildid" "26744644"',
    `"TargetBuildID" "${target}"`,
    `"StateFlags" "${state}"`,
    '"installdir" "Path of Exile 2"',
    `"lastupdated" "${updated}"`,
  ].join("\n"));
}

describe("Steam build review", () => {
  it("uses the manifest in a secondary library and reads the executable patch tag", () => {
    writeManifest();
    writeFileSync(join(install, "PathOfExileSteam.exe"), "tags/0.5.5\0/tags/0.5.5h\0");
    const build = readInstalledSteamBuild(root);
    expect(build).toMatchObject({ buildId: 26744644, installPath: install });
    expect(readSteamPatch(build)).toEqual({ version: "0.5.5h", source: "installed Steam executable" });
  });

  it.each([["6", "26744644"], ["4", "26999999"]])("rejects a pending update (%s, %s)", (state, target) => {
    writeManifest(state, target);
    expect(() => readInstalledSteamBuild(library)).toThrow("update pending");
  });

  it("uses only a logged startup after the manifest's update time", () => {
    writeManifest();
    mkdirSync(join(install, "logs"));
    const log = join(install, "logs", "LatestClient.txt");
    const build = readInstalledSteamBuild(library);
    writeFileSync(log, "2026/11/18 11:50:00 [INFO] poe2_production/tags/0.5.5f\n2026/11/18 13:00:00 Unrelated message\n");
    expect(readSteamPatch(build)).toBeUndefined();
    writeFileSync(log, "2026/11/18 13:00:00 [INFO] poe2_production/tags/0.5.5h\n");
    expect(readSteamPatch(build)).toEqual({ version: "0.5.5h", source: "client launched after the Steam update" });
  });
});
