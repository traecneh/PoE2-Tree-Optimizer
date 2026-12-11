import type { TreeGraph } from "./types";

// Recover older specs that allocated passives before they saved the required variant.
export function resolveAscendancyChoiceIds(
  graph: TreeGraph,
  nodeIds: readonly string[],
  ascendancyId: string | undefined,
  variantOverrides: ReadonlyMap<string, string> = new Map(),
): string[] {
  if (!graph.ascendancyChoices || !ascendancyId) return [];

  const allocated = new Set(nodeIds);
  const selected = new Map(variantOverrides);
  const inferred = new Map<string, Set<string>>();
  for (const nodeId of nodeIds) {
    const savedChoice = graph.ascendancyChoices[nodeId];
    if (savedChoice && !variantOverrides.has(savedChoice.parentNodeId)) {
      selected.set(savedChoice.parentNodeId, nodeId);
    }
    const unlockId = graph.nodes[nodeId]?.visibility?.unlockNodeId;
    const choice = unlockId ? graph.ascendancyChoices[unlockId] : undefined;
    if (!unlockId || !choice) continue;
    const candidates = inferred.get(choice.parentNodeId) ?? new Set<string>();
    candidates.add(unlockId);
    inferred.set(choice.parentNodeId, candidates);
  }

  return Object.entries(graph.ascendancyChoices).flatMap(([id, choice]) => {
    const parent = graph.nodes[choice.parentNodeId];
    if (!allocated.has(choice.parentNodeId) || parent?.ascendancy?.id !== ascendancyId) return [];
    if (selected.has(choice.parentNodeId)) return selected.get(choice.parentNodeId) === id ? [id] : [];
    const candidates = inferred.get(choice.parentNodeId);
    return candidates?.size === 1 && candidates.has(id) ? [id] : [];
  });
}
