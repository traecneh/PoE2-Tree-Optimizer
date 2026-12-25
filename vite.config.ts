import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import type { AtlasTreeSummary } from "./src/atlas/atlasContent";
import type { TreeGraph } from "./src/tree/types";

function githubPagesBase(): string {
  const explicitBase = process.env.VITE_BASE_PATH;
  if (explicitBase) return normalizeBase(explicitBase);

  const repositoryName = process.env.GITHUB_REPOSITORY?.split("/").at(1);
  return normalizeBase(repositoryName ? `/${repositoryName}/` : "/PoE2-Tree-Optimizer/");
}

function normalizeBase(base: string): string {
  if (!base || base === "/") return "/";
  return base.endsWith("/") ? base : `${base}/`;
}

function bundledTreeSummary(): AtlasTreeSummary {
  const source = new URL("./data/tree-graph.json", import.meta.url);
  const fallback = new URL("./public/tree-graph.json", import.meta.url);
  const graph: TreeGraph = JSON.parse(readFileSync(existsSync(source) ? source : fallback, "utf8"));
  const nodes = Object.values(graph.nodes);
  return {
    gameVersion: graph.gameVersion,
    extractedAt: graph.extractedAt,
    nodes: nodes.length,
    connections: graph.edges.length,
    groups: Object.keys(graph.groups).length,
    notables: nodes.filter(node => node.flags.notable).length,
    keystones: nodes.filter(node => node.flags.keystone).length,
    jewelSockets: nodes.filter(node => node.flags.jewelSocket).length,
    ascendancies: new Set(nodes.flatMap(node => node.ascendancy ? [node.ascendancy.id] : [])).size,
    startPositions: Object.keys(graph.classStarts).length,
  };
}

export default defineConfig(({ command }) => ({
  base: command === "build" ? githubPagesBase() : "/",
  plugins: [react()],
  define: { __ATLAS_TREE_SUMMARY__: JSON.stringify(bundledTreeSummary()) },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "support-data", test: /(?:SupportBatch|skillSupportPreferences)\.ts$/ },
            { name: "skill-data", test: /[sS]killPreferencePresets\.ts$/ },
          ],
        },
      },
      input: {
        overview: fileURLToPath(new URL("./index.html", import.meta.url)),
        optimizer: fileURLToPath(new URL("./skill-tree/index.html", import.meta.url)),
        monsters: fileURLToPath(new URL("./monsters/index.html", import.meta.url)),
        puzzles: fileURLToPath(new URL("./puzzles/index.html", import.meta.url)),
        lore: fileURLToPath(new URL("./lore/index.html", import.meta.url)),
      },
    },
  },
}));
