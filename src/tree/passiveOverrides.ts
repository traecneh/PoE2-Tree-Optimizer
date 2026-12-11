import type { ClassStartOption } from "./classStartAliases";
import type { TreeGraph, TreeNode, TreePassiveOverride } from "./types";

export function passiveOverridesFor(graph: TreeGraph, option: ClassStartOption | undefined) {
  if (!option) return {};
  return {
    ...graph.classPassiveOverrides?.[option.className],
    ...graph.ascendancyPassiveOverrides?.[option.ascendancy?.id ?? ""],
  };
}

export function withPassiveOverrides(graph: TreeGraph, overrides: Record<string, TreePassiveOverride>): TreeGraph {
  if (Object.keys(overrides).length === 0) return graph;
  const nodes = { ...graph.nodes };
  for (const [id, override] of Object.entries(overrides)) {
    if (!nodes[id]) continue;
    const { name, stats, flags, art, masteryEffects } = override;
    // Keep the physical graph ID so links, saved routes and allocations still refer to the same spot.
    nodes[id] = { ...nodes[id], name, stats, flags, art, masteryEffects } satisfies TreeNode;
  }
  return { ...graph, nodes };
}
