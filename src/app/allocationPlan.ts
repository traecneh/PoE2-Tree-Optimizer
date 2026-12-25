import type { AllocationPath } from "../tree/pathAllocation";
import { findShortestAllocationPathFromAllocated, treeEdgeKey } from "../tree/pathAllocation";
import type { TreeGraph } from "../tree/types";
import { reachableAllocation, splitPersonalityRoot, type SplitPersonality } from "../tree/splitPersonality";

export type AllocationPlan = {
  splitPersonality?: SplitPersonality;
  committedNodePath: string[];
  committedEdgeKeys: string[];
  previewNodePath: string[];
  previewEdgeKeys: string[];
  previewRouteNodePath: string[];
  previewHighlightNodeIds?: string[];
  previewHighlightEdgeKeys?: string[];
  noAllocationPathNodeId?: string;
};

export function allocationPlanHasPreview(plan: AllocationPlan): boolean {
  return Boolean(plan.previewNodePath.length || plan.previewEdgeKeys.length || plan.previewRouteNodePath.length
    || plan.previewHighlightNodeIds?.length || plan.previewHighlightEdgeKeys?.length || plan.noAllocationPathNodeId);
}

export function discardAllocationPlanPreview(plan: AllocationPlan): AllocationPlan {
  if (!allocationPlanHasPreview(plan)) return plan;
  return { ...plan, previewNodePath: [], previewEdgeKeys: [], previewRouteNodePath: [],
    previewHighlightNodeIds: undefined, previewHighlightEdgeKeys: undefined, noAllocationPathNodeId: undefined };
}

export function reconcileAllocationStarts(
  plan: AllocationPlan, graph: TreeGraph, primary?: string, pathSeekerStart?: string,
): AllocationPlan {
  if (!primary || !graph.nodes[primary]?.flags.classStart || plan.committedNodePath[0] !== primary) return plan;
  const starts = new Set(pathSeekerStart ? [primary, pathSeekerStart] : [primary]);
  const nodes = new Set(plan.committedNodePath);
  const jewelStart = splitPersonalityRoot(graph, plan.splitPersonality, starts, nodes, plan.committedEdgeKeys);
  if (jewelStart) starts.add(jewelStart);
  const previous = plan.committedNodePath.filter(id => graph.nodes[id]?.flags.classStart);
  if ((!plan.splitPersonality || jewelStart) && previous.length === starts.size && previous.every(id => starts.has(id))) return plan;

  // Keep committed branches attached to any remaining start. A pending preview
  // belongs to the old set of starts and must never become a committed branch.
  const reached = reachableAllocation(graph, starts, nodes, plan.committedEdgeKeys);
  const committedNodePath = mergeNodeIds([...starts], plan.committedNodePath.filter(id => reached.has(id)));
  return {
    ...discardAllocationPlanPreview(plan),
    splitPersonality: jewelStart ? plan.splitPersonality : undefined,
    committedNodePath,
    committedEdgeKeys: filterEdgeKeysToNodeIds(plan.committedEdgeKeys, committedNodePath),
  };
}

// Import only the connector needed to power the jewel. Other PoB passives
// remain goals, so the optimizer can still rearrange both sides of the tree.
export function importedJewelAllocation(
  graph: TreeGraph, primary: string, pathSeekerStart: string | undefined, allocated: string[], splitPersonality: SplitPersonality,
): AllocationPlan | undefined {
  const starts = new Set(pathSeekerStart ? [primary, pathSeekerStart] : [primary]);
  const allowed = new Set([...starts, ...allocated.filter(id => !graph.nodes[id]?.flags.ascendancy)]);
  const edges = graph.edges.filter(edge => allowed.has(edge.from) && allowed.has(edge.to));
  const path = findShortestAllocationPathFromAllocated({ ...graph, edges }, starts, splitPersonality.socketId);
  if (!path) return;
  const plan = reconcileAllocationStarts({
    ...emptyAllocationPlanForStart(primary), splitPersonality,
    committedNodePath: mergeNodeIds([...starts], path.nodeIds),
    committedEdgeKeys: [...edgeKeysFromNodePath(path.nodeIds)],
  }, graph, primary, pathSeekerStart);
  return plan.splitPersonality ? plan : undefined;
}

export function emptyAllocationPlanForStart(pathStartNodeId: string | undefined): AllocationPlan {
  return {
    committedNodePath: pathStartNodeId ? [pathStartNodeId] : [],
    committedEdgeKeys: [],
    previewNodePath: [],
    previewEdgeKeys: [],
    previewRouteNodePath: [],
  };
}

export function cloneAllocationPlan(allocationPlan: AllocationPlan): AllocationPlan {
  return {
    splitPersonality: allocationPlan.splitPersonality && { ...allocationPlan.splitPersonality },
    committedNodePath: [...allocationPlan.committedNodePath],
    committedEdgeKeys: [...allocationPlan.committedEdgeKeys],
    previewNodePath: [...allocationPlan.previewNodePath],
    previewEdgeKeys: [...allocationPlan.previewEdgeKeys],
    previewRouteNodePath: [...allocationPlan.previewRouteNodePath],
    previewHighlightNodeIds: allocationPlan.previewHighlightNodeIds
      ? [...allocationPlan.previewHighlightNodeIds]
      : undefined,
    previewHighlightEdgeKeys: allocationPlan.previewHighlightEdgeKeys
      ? [...allocationPlan.previewHighlightEdgeKeys]
      : undefined,
    noAllocationPathNodeId: allocationPlan.noAllocationPathNodeId,
  };
}

export function sanitizeSavedAllocationPlan(
  allocationPlan: AllocationPlan,
  graph: TreeGraph,
  fallbackPathStartNodeId: string | undefined,
): AllocationPlan {
  const committedNodePath = allocationPlan.committedNodePath.filter((nodeId) => graph.nodes[nodeId]);
  const previewNodePath = allocationPlan.previewNodePath.filter((nodeId) => graph.nodes[nodeId]);
  const previewRouteNodePath = allocationPlan.previewRouteNodePath.filter((nodeId) => graph.nodes[nodeId]);
  const availableNodePath = previewNodePath.length > 0 ? previewNodePath : committedNodePath;
  const visibleNodePath = availableNodePath.length > 0
    ? availableNodePath
    : fallbackPathStartNodeId ? [fallbackPathStartNodeId] : [];

  return {
    splitPersonality: allocationPlan.splitPersonality,
    committedNodePath: committedNodePath.length > 0
      ? committedNodePath
      : fallbackPathStartNodeId ? [fallbackPathStartNodeId] : [],
    committedEdgeKeys: filterEdgeKeysToNodeIds(allocationPlan.committedEdgeKeys, committedNodePath),
    previewNodePath,
    previewEdgeKeys: filterEdgeKeysToNodeIds(allocationPlan.previewEdgeKeys, visibleNodePath),
    previewRouteNodePath,
    previewHighlightNodeIds: allocationPlan.previewHighlightNodeIds?.filter((nodeId) => graph.nodes[nodeId]),
    previewHighlightEdgeKeys: allocationPlan.previewHighlightEdgeKeys
      ? filterEdgeKeysToNodeIds(allocationPlan.previewHighlightEdgeKeys, visibleNodePath)
      : undefined,
    noAllocationPathNodeId: allocationPlan.noAllocationPathNodeId && graph.nodes[allocationPlan.noAllocationPathNodeId]
      ? allocationPlan.noAllocationPathNodeId
      : undefined,
  };
}

export function allocationPlanHasVisibleState(allocationPlan: AllocationPlan): boolean {
  return allocationPlan.committedNodePath.length > 0
    || allocationPlan.previewNodePath.length > 0
    || allocationPlan.previewEdgeKeys.length > 0
    || allocationPlan.previewRouteNodePath.length > 0
    || Boolean(allocationPlan.noAllocationPathNodeId);
}

export function allocationPlanNodeIds(allocationPlan: AllocationPlan): string[] {
  return mergeNodeIds(
    allocationPlan.committedNodePath,
    allocationPlan.previewNodePath,
    allocationPlan.previewRouteNodePath,
    allocationPlan.previewHighlightNodeIds ?? [],
    allocationPlan.noAllocationPathNodeId ? [allocationPlan.noAllocationPathNodeId] : [],
  );
}

export function pruneAllocationBranch(graph: TreeGraph, nodePath: string[], edgeKeys: string[], nodeId: string): string[] {
  if (!nodePath.slice(1).some(id => graph.nodes[id]?.flags.classStart)) return pruneNodePathOnClick(nodePath, nodeId);
  // Optimized paths can interleave nodes from different starts. Truncate only
  // the connected branch that was clicked and retain the independent paths.
  const branch = reachableAllocation(graph, new Set([nodeId]), new Set(nodePath), edgeKeys);
  const index = nodePath.indexOf(nodeId);
  const keepClicked = graph.nodes[nodeId]?.flags.classStart || nodePath.slice(index + 1).some(id => branch.has(id));
  return nodePath.filter((id, i) => !branch.has(id) || i < index || (i === index && keepClicked));
}

export function pruneNodePathOnClick(nodePath: string[], nodeId: string): string[] {
  const nodeIndex = nodePath.lastIndexOf(nodeId);
  if (nodeIndex === -1) return [];
  if (nodeIndex <= 0) return nodePath.slice(0, 1);
  const clickedEndpoint = nodeIndex === nodePath.length - 1;
  return nodePath.slice(0, clickedEndpoint ? nodeIndex : nodeIndex + 1);
}

export function allocationPathFromNodePath(nodePath: string[]): AllocationPath | undefined {
  const startNodeId = nodePath[0];
  const targetNodeId = nodePath[nodePath.length - 1];
  if (!startNodeId || !targetNodeId) return undefined;

  return {
    startNodeId,
    targetNodeId,
    nodeIds: nodePath,
    edgeKeys: Array.from(edgeKeysFromNodePath(nodePath)),
    pointCost: Math.max(0, nodePath.length - 1),
  };
}

export function appendUniqueNodePath(currentNodePath: string[], routeNodePath: string[]): string[] {
  const nodeIds = [...currentNodePath];
  const seen = new Set(nodeIds);

  for (const nodeId of routeNodePath) {
    if (seen.has(nodeId)) continue;
    seen.add(nodeId);
    nodeIds.push(nodeId);
  }

  return nodeIds;
}

export function edgeKeysFromNodePath(nodePath: string[]): Set<string> {
  return new Set(nodePath.slice(1).map((nodeId, index) => treeEdgeKey(nodePath[index], nodeId)));
}

export function mergeEdgeKeys(...edgeKeyGroups: string[][]): string[] {
  return Array.from(new Set(edgeKeyGroups.flat()));
}

export function mergeNodeIds(...nodeIdGroups: string[][]): string[] {
  return Array.from(new Set(nodeIdGroups.flat()));
}

export function pendingAllocationNodeIds(
  previewNodePath: string[],
  committedNodePath: string[],
  previewRouteNodePath: string[],
  previewHighlightNodeIds?: string[],
): Set<string> {
  if (previewHighlightNodeIds) return new Set(previewHighlightNodeIds);

  const committedNodeIds = new Set(committedNodePath);
  const nodeIds = new Set(previewNodePath.filter((nodeId) => !committedNodeIds.has(nodeId)));
  const routeStartNodeId = previewRouteNodePath[0];
  if (routeStartNodeId) nodeIds.add(routeStartNodeId);
  return nodeIds;
}

export function pendingAllocationEdgeKeys(
  previewEdgeKeys: string[],
  committedEdgeKeys: string[],
  previewHighlightEdgeKeys?: string[],
): Set<string> {
  if (previewHighlightEdgeKeys) return new Set(previewHighlightEdgeKeys);

  const committed = new Set(committedEdgeKeys);
  return new Set(previewEdgeKeys.filter((edgeKey) => !committed.has(edgeKey)));
}

export function filterEdgeKeysToNodeIds(edgeKeys: string[], nodePath: string[]): string[] {
  const nodeIds = new Set(nodePath);
  return edgeKeys.filter((edgeKey) => {
    const [from, to] = edgeKeyNodeIds(edgeKey);
    return nodeIds.has(from) && nodeIds.has(to);
  });
}

export function nodePathEndpoint(nodePath: string[]): string | undefined {
  return nodePath[nodePath.length - 1];
}

function edgeKeyNodeIds(edgeKey: string): [string, string] {
  const [from, to] = edgeKey.split("::");
  return [from, to];
}
