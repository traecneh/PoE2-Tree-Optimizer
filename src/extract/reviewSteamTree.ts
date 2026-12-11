import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { indexedTreeSnapshots } from "../atlas/treeSnapshots";
import { buildPassiveIconAssetManifest, type PassiveIconAssetManifest } from "../tree/passiveIconAssets";
import { validateTreeGraph } from "../tree/validateTreeGraph";
import { readTreeGraph } from "./passiveIconAssets";
import { readInstalledSteamBuild, readSteamPatch } from "./steamBuild";
import { compareRecords, compareTreeGraphs, describeNodeChanges, readSnapshotIcons } from "./treeSnapshotDiff";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
const exporterPackage = "pathofexile-dat@16.0.1";

export async function reviewSteamTree(root: string, steamRoot?: string) {
  const before = readTreeGraph(join(root, "data", "tree-graph.json"));
  const indexed = indexedTreeSnapshots.find(snapshot =>
    snapshot.version === before.gameVersion && snapshot.extractedAt === before.extractedAt,
  );
  const bundledBuild = indexed?.steamBuild;
  if (!bundledBuild) throw new Error(`The bundled ${before.gameVersion} snapshot has no matching Steam build in treeSnapshots.ts.`);

  const installed = readInstalledSteamBuild(steamRoot);
  const patch = readSteamPatch(installed);
  console.log(`Bundled tree: ${before.gameVersion} (Steam build ${bundledBuild})`);
  console.log(`Installed: ${patch?.version ?? "patch tag unavailable"} (Steam build ${installed.buildId})`);
  if (installed.buildId <= bundledBuild) {
    if (installed.buildId === bundledBuild && patch && patch.version !== before.gameVersion) {
      throw new Error("The installed game tag and bundled snapshot disagree for the same Steam build.");
    }
    console.log(installed.buildId === bundledBuild
      ? "Steam build matches the bundled tree. Extraction skipped."
      : "Steam build is older than the bundled tree. Extraction skipped.");
    return;
  }
  if (!patch) {
    throw new Error("Steam has a newer build, but its patch tag could not be confirmed. Launch the updated game once and rerun.");
  }
  if (Number(process.versions.node.split(".")[0]) < 22) {
    throw new Error("Extracting a newer build requires Node.js 22 or newer.");
  }

  const indexStats = statSync(installed.bundleIndexPath);
  const reviewDir = join(root, "var", "tree-reviews");
  mkdirSync(reviewDir, { recursive: true });
  const stage = mkdtempSync(join(reviewDir, `${patch.version}-${installed.buildId}-`));
  console.log(`Review directory: ${stage}`);

  const config = JSON.parse(readFileSync(join(repoRoot, "tools", "passive-tree-export.config.json"), "utf8")) as {
    steam: string;
    files: string[];
    patch?: string;
  };
  config.steam = installed.installPath;
  delete config.patch;
  writeJson(join(stage, "config.json"), config);
  const bundlesModule = installExporter(stage);
  run(process.execPath, [join(repoRoot, "tools", "export-steam-tree-inputs.mjs"), bundlesModule.href], stage);

  const graphPath = "tree-graph.json";
  const psg = join("files", "metadata@passiveskillgraph.psg");
  const descriptions = config.files.filter(path => path.endsWith(".csd"))
    .flatMap(path => ["--stat-descriptions", join("files", path.replaceAll("/", "@"))]);
  run(process.execPath, [
    "--import", import.meta.resolve("tsx"),
    join(repoRoot, "src", "extract", "cli.ts"), "graph",
    "--install", installed.installPath, "--game-version", patch.version, "--graph", graphPath,
    "--psg", psg,
    "--skills", join("tables", "English", "PassiveSkills.json"),
    "--stats", join("tables", "English", "Stats.json"),
    ...descriptions,
  ], stage);

  const candidatePath = join(stage, graphPath);
  const after = readTreeGraph(candidatePath);
  after.source.path = relative(root, join(stage, psg)).replaceAll("\\", "/");
  writeJson(candidatePath, after);
  const validation = validateTreeGraph(after);
  writeJson(join(stage, "validation-report.json"), validation);
  if (validation.issues.some(issue => issue.code !== "missing-stats")) {
    throw new Error("The candidate graph failed validation. See validation-report.json in the review directory.");
  }

  const candidateAssets = join(stage, "tree-assets");
  const manifest = buildPassiveIconAssetManifest(after, "/tree-assets/icons");
  console.log(`Exporting ${manifest.totalIcons} passive icons from the Steam bundles.`);
  await exportIcons(bundlesModule, installed.installPath, stage, candidateAssets, manifest);
  const latest = readInstalledSteamBuild(steamRoot);
  const latestIndex = statSync(latest.bundleIndexPath);
  if (!isDeepStrictEqual(installed, latest) || latestIndex.mtimeMs !== indexStats.mtimeMs || latestIndex.size !== indexStats.size) {
    throw new Error("The Steam installation changed during extraction. Rerun after Steam finishes updating.");
  }

  const bundledAssets = join(root, "data", "tree-assets");
  const bundledManifest = JSON.parse(readFileSync(join(bundledAssets, "icon-manifest.json"), "utf8")) as PassiveIconAssetManifest;
  const changes = {
    ...compareTreeGraphs(before, after),
    icons: compareRecords(readSnapshotIcons(bundledAssets, bundledManifest), readSnapshotIcons(candidateAssets, manifest)),
  };
  const report = {
    bundled: { version: before.gameVersion, steamBuild: bundledBuild, extractedAt: before.extractedAt },
    candidate: { version: after.gameVersion, steamBuild: installed.buildId, extractedAt: after.extractedAt, patchSource: patch.source },
    validationWarnings: validation.issues.length,
    changes,
  };
  const hasChanges = (diff: { added: unknown[]; removed: unknown[]; changed: unknown[] }) =>
    Boolean(diff.added.length || diff.removed.length || diff.changed.length);
  const identical = !Object.values(changes).some(hasChanges);
  const rows = [
    ["Nodes", changes.nodes],
    ["Connections", changes.connections],
    ["Groups", changes.groups],
    ["Class starts", changes.classStarts],
    ["Icons", changes.icons],
  ] as const;
  const nodeExamples = describeNodeChanges(changes.nodes);
  const summary = [
    `# PoE2 tree review · ${report.bundled.version} → ${report.candidate.version}`,
    "",
    `Steam build ${report.bundled.steamBuild} → ${report.candidate.steamBuild} (${patch.source})`,
    "",
    identical ? "Tree and exported icons match the bundled snapshot." : "Tree or exported icons changed.",
    `Graph validation passed with ${report.validationWarnings} warning(s).`,
    "",
    "| Item | Bundled | Candidate | Added | Removed | Changed |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    ...rows.map(([name, diff]) =>
      `| ${name} | ${diff.beforeCount} | ${diff.afterCount} | ${diff.added.length} | ${diff.removed.length} | ${diff.changed.length} |`),
    ...(hasChanges(changes.bounds) ? ["", "Tree bounds changed."] : []),
    ...(hasChanges(changes.schema) ? ["", "Graph schema version changed."] : []),
    ...(nodeExamples.length ? ["", "## Example node changes", "", ...nodeExamples] : []),
    "",
    "See [comparison.json](comparison.json) for the full before-and-after values and [validation-report.json](validation-report.json) for graph validation.",
    "",
  ].join("\n");
  writeJson(join(stage, "comparison.json"), report);
  writeFileSync(join(stage, "review.md"), summary);
  console.log(summary);
  console.log(`Review report: ${join(stage, "review.md")}`);
  return stage;
}

function installExporter(stage: string): URL {
  // Keep the extractor and its Node.js requirements out of the website build.
  const packagePath = join(stage, "package.json");
  writeJson(packagePath, { private: true });
  const args = ["install", "--no-save", "--no-package-lock", "--ignore-scripts", "--no-audit", "--no-fund", exporterPackage];
  if (process.platform === "win32") {
    run("cmd.exe", ["/d", "/s", "/c", `npm ${args.join(" ")}`], stage);
  } else {
    run("npm", args, stage);
  }
  return pathToFileURL(createRequire(packagePath).resolve("pathofexile-dat/bundles.js"));
}

async function exportIcons(
  bundlesModule: URL,
  installPath: string,
  stage: string,
  assets: string,
  manifest: PassiveIconAssetManifest,
) {
  const { BUNDLES_DIR, FileLoader } = await import(bundlesModule.href) as {
    BUNDLES_DIR: string;
    FileLoader: {
      create(loader: { fetchFile(name: string): Promise<Uint8Array> }): Promise<{
        getFileContents(path: string): Promise<Uint8Array>;
      }>;
    };
  };
  const bundles = new Map<string, Buffer>();
  const loader = await FileLoader.create({
    async fetchFile(name) {
      const cached = bundles.get(name);
      if (cached) return cached;
      const file = await readFile(join(installPath, BUNDLES_DIR, name));
      bundles.set(name, file);
      return file;
    },
  });
  const dds = join(stage, "icon-dds");
  mkdirSync(dds, { recursive: true });
  for (const { assetKey, source } of manifest.icons) {
    writeFileSync(join(dds, `${assetKey}.dds`), await loader.getFileContents(source));
  }
  run("python", [join(repoRoot, "tools", "magick-dds-shim.py"), "--batch", dds, join(assets, "icons")], stage);
  writeJson(join(assets, "icon-manifest.json"), manifest);
}

function writeJson(path: string, value: unknown) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function run(command: string, args: string[], cwd: string) {
  execFileSync(command, args, { cwd, stdio: "inherit" });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const { values } = parseArgs({ options: { "steam-root": { type: "string" }, help: { type: "boolean" } } });
    if (values.help) console.log("Usage: npm run review:tree -- [--steam-root <Steam or library directory>]");
    else await reviewSteamTree(repoRoot, values["steam-root"]);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
