import type { TreeGraph, TreeNode } from "./types";

export type TreeVisibilityState = {
  selectedAscendancyId?: string;
  allocatedAscendancyNodeIds?: ReadonlySet<string> | readonly string[];
};

export function filterVisibleTreeGraph(
  graph: TreeGraph,
  state: TreeVisibilityState,
): TreeGraph {
  const allocatedAscendancyNodeIds = toReadonlySet(state.allocatedAscendancyNodeIds);
  const chosenByParent = new Map(
    Object.entries(graph.ascendancyChoices ?? {})
      .filter(([id, choice]) => allocatedAscendancyNodeIds.has(id) && allocatedAscendancyNodeIds.has(choice.parentNodeId))
      .map(([, choice]) => [choice.parentNodeId, choice]),
  );
  const nodes: TreeGraph["nodes"] = Object.create(null);
  const visibility = { selectedAscendancyId: state.selectedAscendancyId, allocatedAscendancyNodeIds };
  for (const id of Object.keys(graph.nodes)) {
    const node = graph.nodes[id];
    if (node.ascendancyChoicePlaceholderFor && chosenByParent.has(node.ascendancyChoicePlaceholderFor)) continue;
    if (!isTreeNodeVisible(node, visibility)) continue;
    const choice = chosenByParent.get(id);
    nodes[id] = choice ? { ...node, stats: [...choice.stats, ...node.stats] } : node;
  }

  const groups: TreeGraph["groups"] = Object.create(null);
  for (const groupId of Object.keys(graph.groups)) {
    const group = graph.groups[groupId];
    const nodeIds = group.nodeIds.filter(id => Object.hasOwn(nodes, id));
    if (nodeIds.length) groups[groupId] = { ...group, nodeIds };
  }
  const edges = graph.edges.filter(edge => Object.hasOwn(nodes, edge.from) && Object.hasOwn(nodes, edge.to));

  return {
    ...graph,
    nodes,
    groups,
    edges,
  };
}

export function isTreeNodeVisible(
  node: TreeNode,
  state: {
    selectedAscendancyId?: string;
    allocatedAscendancyNodeIds: ReadonlySet<string>;
  },
): boolean {
  if (node.ascendancy?.disabled) return false;
  const visibility = node.visibility;
  if (!visibility) return true;
  if (state.selectedAscendancyId !== visibility.requiredAscendancy.id) return false;
  if (!visibility.unlockNodeId) return true;
  return state.allocatedAscendancyNodeIds.has(visibility.unlockNodeId);
}

function toReadonlySet(values: ReadonlySet<string> | readonly string[] | undefined): ReadonlySet<string> {
  return values instanceof Set ? values : new Set(values ?? []);
}
