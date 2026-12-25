import {
  buildExactGoalTable, buildOptimizerGraph, findShortestNodeCostRoutes, orderConnectedSolutionNodeIds,
  routeNodeIndexesFromSearch, shortestMetricSolution, type BuildGoalsOptimizeRequest,
} from "./buildGoalsOptimizer";
import { createBuildGoalsValidation } from "./buildGoalsValidation";
import { availableMainPointLimit } from "./allocationConstraints";
import { countMainPassivePoints, pathSeekerBenefits } from "./passivePointBudget";
import { isAllocatableTreeEdge, treeEdgeKey } from "./pathAllocation";
import { reachableAllocation, splitPersonalityStarts, type SplitPersonality } from "./splitPersonality";

type Index = ReturnType<typeof buildOptimizerGraph>;
type Tree = { nodeIndexes: Set<number>; edgeKeys: Set<string> };
type Roll = { classId: SplitPersonality["classId"]; root: number; entries: number[] };
type Search = { index: Index; goals: string[]; sockets: number[]; rolls: Roll[]; base: number[] };
type Choice = { cost: number; socket: number; roll: Roll; trace: () => Tree };
export type SplitRoute = { nodeIds: string[]; edges: string[]; jewel: SplitPersonality; points: number };
export type SplitComparison = {
  baseline?: number; route?: SplitRoute; exact: boolean; limit: number; socketCount: number; rollCount: number;
};

// Keep paid passives by default, including those downstream of an existing jewel.
// Those nodes become required goals until a replacement start can reach them.
function comparisonBase(request: BuildGoalsOptimizeRequest, replan: boolean) {
  const { graph, baseNodeIds, baseEdgeKeys, visibility } = request;
  const root = request.rootNodeId ?? baseNodeIds[0];
  const { additionalRootId } = pathSeekerBenefits(graph, root, visibility);
  const starts = new Set(additionalRootId ? [root, additionalRootId] : [root]);
  const reached = replan ? starts : reachableAllocation(graph, starts, new Set(baseNodeIds), baseEdgeKeys);
  const detached = replan ? [] : baseNodeIds.filter(id => !reached.has(id) && !graph.nodes[id]?.flags.classStart);
  return {
    ...request, mode: "shortest" as const, splitPersonality: undefined,
    baseNodeIds: [...reached], baseEdgeKeys: baseEdgeKeys.filter(key => key.split("::").every(id => reached.has(id))),
    goalNodeIds: [...request.goalNodeIds, ...detached],
  };
}

export function compareSplitPersonality(request: BuildGoalsOptimizeRequest, replan = false): SplitComparison {
  const validation = createBuildGoalsValidation(comparisonBase(request, replan));
  if (validation.issues.length) throw new Error(validation.issues[0].message);
  const { preparedRequest: prepared, allowed } = validation;
  const { graph, baseNodeIds, baseEdgeKeys } = prepared;
  const index = buildOptimizerGraph(graph, baseNodeIds);
  const at = (id: string) => index.nodeIndexById.get(id)!;
  const base = baseNodeIds.map(at);
  const goals = prepared.goalNodeIds.filter(id => !index.baseNodeSet.has(id));
  const rolls: Roll[] = [];
  for (const classId of Object.keys(splitPersonalityStarts) as SplitPersonality["classId"][]) {
    const id = graph.classStarts[classId];
    if (!id || index.baseNodeSet.has(id) || prepared.excludedNodeIds?.includes(id)) continue;
    const entries = request.graph.edges.flatMap(edge => {
      const next = edge.from === id ? edge.to : edge.to === id ? edge.from : undefined;
      return next && allowed.has(next) && isAllocatableTreeEdge(request.graph, edge) ? [at(next)] : [];
    });
    if (entries.length) rolls.push({ classId, root: at(id), entries });
  }
  const distance = findShortestNodeCostRoutes(base, index.adjacency, index.nodeCosts).costs;
  const sockets = [...allowed].filter(id => graph.nodes[id].flags.jewelSocket && Number.isFinite(distance[at(id)]))
    .map(at).sort((a, b) => index.nodeCosts[a] - index.nodeCosts[b] || distance[a] - distance[b] || a - b);
  // Preserve an equipped jewel when an equally cheap alternative is available.
  const existing = request.splitPersonality;
  if (existing) {
    rolls.sort((a, b) => Number(b.classId === existing.classId) - Number(a.classId === existing.classId));
    sockets.sort((a, b) => Number(b === at(existing.socketId)) - Number(a === at(existing.socketId)));
  }
  const search = { index, goals, sockets, rolls, base };
  const exact = goals.length <= 8 && index.nodeIds.length * 2 ** (goals.length + 1) <= 3_000_000;
  const { baseline, best } = exact ? exactComparison(search) : estimatedComparison(search);
  const fixed = countMainPassivePoints(graph, baseNodeIds);
  const result: SplitComparison = {
    baseline: Number.isFinite(baseline) ? fixed + baseline : undefined, limit: availableMainPointLimit(request),
    exact, socketCount: sockets.length, rollCount: rolls.length,
  };
  if (!best || !Number.isFinite(best.cost)) return result;
  const tree = best.trace();
  const edges = [...new Set([...baseEdgeKeys, ...tree.edgeKeys])].filter(key => !index.startLinks.has(key));
  const nodeIds = orderConnectedSolutionNodeIds([...baseNodeIds, index.nodeIds[best.roll.root]],
    [...tree.nodeIndexes].map(i => index.nodeIds[i]), edges);
  result.route = {
    nodeIds, edges, points: countMainPassivePoints(graph, nodeIds),
    jewel: { classId: best.roll.classId, socketId: index.nodeIds[best.socket] },
  };
  return result;
}

// A legal allocation can be separated into two trees. The original starts
// must pay for a route to the socket. The jewel start can serve any subset
// of the remaining goals. One table supplies every subset and socket query.
function exactComparison({ index, goals, sockets, rolls, base }: Search) {
  const primary = 1 << goals.length;
  const { costs, trace, fullMask } = buildExactGoalTable(index, [...goals, index.nodeIds[base[0]]]);
  const baseline = costs[fullMask][base[0]];
  let best: Choice | undefined;
  for (const roll of rolls) {
    // The extra start may have several independent outgoing branches. Combine
    // them here, keeping the start out of every path used to power the jewel.
    const secondary = new Float64Array(primary);
    const branches: number[][] = [[]];
    for (let mask = 1; mask < primary; mask++) {
      secondary[mask] = Infinity;
      for (const entry of roll.entries) {
        if (costs[mask][entry] >= secondary[mask]) continue;
        secondary[mask] = costs[mask][entry];
        branches[mask] = [entry];
      }
      for (let left = (mask - 1) & mask; left; left = (left - 1) & mask) {
        const right = mask ^ left;
        if (secondary[left] + secondary[right] >= secondary[mask]) continue;
        secondary[mask] = secondary[left] + secondary[right];
        branches[mask] = [left, right];
      }
    }
    function addBranches(tree: Tree, mask: number) {
      if (!mask) return;
      const [entry, right] = branches[mask];
      if (right !== undefined) {
        addBranches(tree, entry);
        addBranches(tree, right);
        return;
      }
      const part = trace(mask, entry);
      part.nodeIndexes.forEach(i => tree.nodeIndexes.add(i));
      part.edgeKeys.forEach(key => tree.edgeKeys.add(key));
      tree.edgeKeys.add(treeEdgeKey(index.nodeIds[roll.root], index.nodeIds[entry]));
    }
    for (const socket of sockets) {
      for (let mask = 0; mask < primary; mask++) {
        const cost = costs[fullMask ^ mask][socket] + secondary[mask];
        if (!Number.isFinite(cost) || best && cost >= best.cost) continue;
        best = { cost, socket, roll, trace: () => {
          const tree = trace(fullMask ^ mask, socket);
          addBranches(tree, mask);
          return tree;
        } };
      }
    }
  }
  return { baseline, best };
}

// For larger builds share the goal-to-goal searches across rolls. Add the
// cheapest independent connector for each socket, crediting shared travel.
function estimatedComparison({ index, goals, sockets, rolls, base }: Search) {
  const { adjacency, nodeCosts, nodeIds } = index;
  const terminals = goals.map(label => {
    const nodeIndex = index.nodeIndexById.get(label)!;
    return { label, nodeIndex, search: findShortestNodeCostRoutes([nodeIndex], adjacency, nodeCosts) };
  });
  function forest(roll?: Roll) {
    const links = adjacency.slice();
    if (roll) links[roll.root] = roll.entries;
    const search = findShortestNodeCostRoutes(roll ? [...base, roll.root] : base, links, nodeCosts);
    return shortestMetricSolution([{ label: "base", nodeIndex: roll?.root, search }, ...terminals], index);
  }
  const plain = forest();
  const baseline = plain ? plain.nodeIndexes.size - base.length : Infinity;
  let best: Choice | undefined;
  for (const roll of rolls) {
    const tree = forest(roll);
    if (!tree) continue;
    tree.nodeIndexes.delete(roll.root);
    const connector = findShortestNodeCostRoutes(base, adjacency, nodeCosts.map((c, i) => tree.nodeIndexes.has(i) ? 0 : c));
    for (const socket of sockets) {
      const cost = tree.nodeIndexes.size - base.length + connector.costs[socket];
      if (!Number.isFinite(cost) || best && cost >= best.cost) continue;
      best = { cost, socket, roll, trace: () => {
        const path = routeNodeIndexesFromSearch(connector, socket);
        path.forEach((i, k) => {
          tree.nodeIndexes.add(i);
          if (k) tree.edgeKeys.add(treeEdgeKey(nodeIds[path[k - 1]], nodeIds[i]));
        });
        return tree;
      } };
    }
  }
  return { best, baseline };
}

export function validateSplitRoute(request: BuildGoalsOptimizeRequest, route: SplitRoute, replan: boolean) {
  const { goalNodeIds } = comparisonBase(request, replan);
  const allocated = new Set(route.nodeIds);
  const required = [...goalNodeIds, ...(request.weaponSets?.attachmentNodeIds ?? []),
    ...(!replan ? request.baseNodeIds.filter(id => !request.graph.nodes[id].flags.classStart) : [])];
  if (required.some(id => !allocated.has(id)) || route.points !== countMainPassivePoints(request.graph, route.nodeIds)
    || !allocated.has(request.graph.classStarts[route.jewel.classId])) return "The suggested route no longer matches your build.";
  return createBuildGoalsValidation({ ...request, mode: "shortest", baseNodeIds: route.nodeIds,
    baseEdgeKeys: route.edges, splitPersonality: route.jewel }).issues[0]?.message;
}
