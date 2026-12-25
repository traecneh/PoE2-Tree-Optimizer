import { publicAssetPath } from "./publicAssetPaths";
import type { TreeGraph } from "./types";

export async function loadPublicTreeGraph(): Promise<TreeGraph> {
  const response = await fetch(publicAssetPath("tree-graph.json"));
  if (!response.ok) throw new Error("Could not load passive tree graph.");
  return response.json();
}

// The header and optimizer share one read of the immutable public snapshot.
// A failed load must still allow a later search to retry.
export function sharedTreeLoader(load = loadPublicTreeGraph) {
  let pending: Promise<TreeGraph> | undefined;
  return () => pending ??= load().catch(error => {
    pending = undefined;
    throw error;
  });
}
