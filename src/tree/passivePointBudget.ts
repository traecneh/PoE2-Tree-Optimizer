import type { TreeGraph } from "./types";

export const maxPassiveAllocationPointCount = 123;

type AscendancyState = { selectedAscendancyId?: string; allocatedAscendancyNodeIds?: readonly string[] };

export function pathSeekerBenefits(graph: TreeGraph, root: string | undefined, visibility?: AscendancyState) {
  const none = { pointBonus: 0, additionalRootId: undefined };
  if (!root || root !== graph.classStarts.RANGER || visibility?.selectedAscendancyId !== "Ranger3") return none;
  const ids = new Set(visibility.allocatedAscendancyNodeIds);
  // The two +1 passives flank Path Seeker on the Steam tree. A choice is a
  // variant of the notable, never a third paid ascendancy node.
  const hasSmall = (id: string) => ids.has(id) && graph.nodes[id]?.ascendancy?.id === "Ranger3"
    && graph.nodes[id].stats.includes("+1 Passive Skill Points");
  if (!hasSmall("12183")) return none;
  const choices = Object.entries(graph.ascendancyChoices ?? {}).filter(([id, choice]) =>
    choice.startClassId && ids.has(id) && ids.has(choice.parentNodeId)
    && graph.nodes[choice.parentNodeId]?.ascendancy?.id === "Ranger3");
  const chosen = choices.length === 1 ? choices[0][1] : undefined;
  const additionalRootId = chosen?.startClassId ? graph.classStarts[chosen.startClassId] : undefined;
  const secondSmall = hasSmall("36676") && ids.has("16433");
  return { pointBonus: 1 + Number(secondSmall) + (chosen?.passivePointsGranted ?? 0), additionalRootId };
}

export function passivePointLimit(request: {
  graph?: TreeGraph; rootNodeId?: string; baseNodeIds?: string[]; visibility?: AscendancyState;
}) {
  if (!request.graph) return maxPassiveAllocationPointCount;
  const root = request.rootNodeId ?? request.baseNodeIds?.[0];
  return maxPassiveAllocationPointCount + pathSeekerBenefits(request.graph, root, request.visibility).pointBonus;
}

export function countMainPassivePoints(graph: TreeGraph, nodeIds: readonly string[]): number {
  return [...new Set(nodeIds)].filter((id) => {
    const node = graph.nodes[id];
    return node && !node.flags.classStart && !node.flags.ascendancy;
  }).length;
}

export function normalizeMainPointLimit(value: unknown, maximum = maxPassiveAllocationPointCount): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(maximum, Math.floor(value)))
    : maximum;
}
