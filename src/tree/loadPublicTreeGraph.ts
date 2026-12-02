import { publicAssetPath } from "./publicAssetPaths";
import type { TreeGraph } from "./types";

export async function loadPublicTreeGraph(): Promise<TreeGraph> {
  const response = await fetch(publicAssetPath("tree-graph.json"));
  if (!response.ok) throw new Error("Could not load passive tree graph.");
  return response.json();
}
