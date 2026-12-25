import { useEffect, useMemo } from "react";
import { findAllocationDistancesFrom } from "../tree/pathAllocation";
import { createPassiveSearchIndex, searchPassiveTree, warmPassiveSearchIndex } from "../tree/passiveSearch";
import type { TreeGraph } from "../tree/types";
import type { BuildGoalsPanelGoal } from "../viewer/BuildGoalsPanel";
import type { PassiveSearchPanelResult } from "../viewer/PassiveSearchPanel";

type UsePassiveGoalViewModelOptions = {
  visibleGraph: TreeGraph;
  searchQuery: string;
  buildGoalNodeIds: string[];
  allocationDistanceNodeIds: ReadonlySet<string>;
  displayAllocatedNodeIds: ReadonlySet<string>;
};

export function usePassiveGoalViewModel({
  visibleGraph,
  searchQuery,
  buildGoalNodeIds,
  allocationDistanceNodeIds,
  displayAllocatedNodeIds,
}: UsePassiveGoalViewModelOptions) {
  // Don't traverse the graph before the first paint. Keep the same index and
  // distances while typing, but independently invalidate them when inputs change.
  useEffect(() => warmPassiveSearchIndex(visibleGraph), [visibleGraph]);
  const getIndex = useMemo(() => {
    let index: ReturnType<typeof createPassiveSearchIndex> | undefined;
    return () => index ??= createPassiveSearchIndex(visibleGraph);
  }, [visibleGraph]);
  const searchResults = useMemo(
    () => searchQuery.trim() ? searchPassiveTree(getIndex(), searchQuery) : [],
    [getIndex, searchQuery],
  );
  const getDistances = useMemo(() => {
    let distances: Map<string, number> | undefined;
    return () => distances ??= findAllocationDistancesFrom(visibleGraph, allocationDistanceNodeIds);
  }, [allocationDistanceNodeIds, visibleGraph]);
  useEffect(() => {
    if (typeof requestIdleCallback === "undefined") return;
    const id = requestIdleCallback(getDistances);
    return () => cancelIdleCallback(id);
  }, [getDistances]);
  const buildGoalPanelGoals = useMemo<BuildGoalsPanelGoal[]>(
    () => buildGoalNodeIds.flatMap((nodeId) => {
      const node = visibleGraph.nodes[nodeId];
      if (!node) return [];
      return [{
        node,
        allocationDistance: getDistances().get(nodeId),
        reached: allocationDistanceNodeIds.has(nodeId),
      }];
    }),
    [allocationDistanceNodeIds, getDistances, buildGoalNodeIds, visibleGraph.nodes],
  );
  const searchResultsWithAllocationDistance = useMemo<PassiveSearchPanelResult[]>(
    () => searchResults
      .map((result, searchIndex) => ({
        result: {
          ...result,
          allocationDistance: getDistances().get(result.node.id),
          allocated: displayAllocatedNodeIds.has(result.node.id),
        },
        searchIndex,
      }))
      .sort((left, right) => (
        compareAllocationDistances(left.result.allocationDistance, right.result.allocationDistance)
        || left.searchIndex - right.searchIndex
      ))
      .map(({ result }) => result),
    [getDistances, displayAllocatedNodeIds, searchResults],
  );
  const searchMatchNodeIds = useMemo(
    () => new Set(searchResults.map(({ node }) => node.id)),
    [searchResults],
  );

  return {
    get allocationDistances() { return getDistances(); },
    buildGoalPanelGoals,
    searchResultsWithAllocationDistance,
    searchMatchNodeIds,
  };
}

function compareAllocationDistances(left: number | undefined, right: number | undefined): number {
  return allocationDistanceSortValue(left) - allocationDistanceSortValue(right);
}

function allocationDistanceSortValue(distance: number | undefined): number {
  return distance ?? Number.POSITIVE_INFINITY;
}
