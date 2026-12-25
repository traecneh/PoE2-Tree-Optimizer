import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { currentOptimizedRouteChoice, type OptimizedRouteChoice, type RouteScoreVersion } from "../tree/optimizedRouteChoice";
import { treeEdgeKey } from "../tree/pathAllocation";
import type { TreeGraph } from "../tree/types";
import {
  allocationPlanHasVisibleState,
  allocationPlanNodeIds,
  emptyAllocationPlanForStart,
  type AllocationPlan,
} from "./allocationPlan";
import { canAddBuildGoal } from "./buildWorkflow";
import type { SavedRouteRestoration } from "./useSavedBuildWorkflow";
import type { AllocatedTreeScore } from "../tree/allocatedTreeScore";

type UseTreeStateCleanupEffectsOptions = {
  visibleGraph: TreeGraph;
  pathStartNodeId: string | undefined;
  allocationPlan: AllocationPlan;
  setAllocationPlan: Dispatch<SetStateAction<AllocationPlan>>;
  savedRouteRestoration?: SavedRouteRestoration;
  currentScoreVersion?: RouteScoreVersion;
  allocationScore?: AllocatedTreeScore;
  onSavedScoreNeedsRefresh?: (buildId: string) => void;
  setAppliedOptimizedRouteChoice?: Dispatch<SetStateAction<OptimizedRouteChoice | undefined>>;
  clearOptimizedRouteState: () => void;
  setBuildGoalNodeIds: Dispatch<SetStateAction<string[]>>;
  searchFocusedNodeId: string | undefined;
  setSearchFocusedNodeId: Dispatch<SetStateAction<string | undefined>>;
};

export function useTreeStateCleanupEffects({
  visibleGraph,
  pathStartNodeId,
  allocationPlan,
  setAllocationPlan,
  savedRouteRestoration,
  currentScoreVersion,
  allocationScore,
  onSavedScoreNeedsRefresh,
  setAppliedOptimizedRouteChoice,
  clearOptimizedRouteState,
  setBuildGoalNodeIds,
  searchFocusedNodeId,
  setSearchFocusedNodeId,
}: UseTreeStateCleanupEffectsOptions) {
  const consumedRestoration = useRef<SavedRouteRestoration | undefined>(undefined);

  useEffect(() => {
    clearOptimizedRouteState();
    setAllocationPlan((current) => {
      const currentPlanHasState = allocationPlanHasVisibleState(current);
      const currentPlanIsValid = allocationPlanNodeIds(current).every((nodeId) => visibleGraph.nodes[nodeId]);
      if (currentPlanHasState && currentPlanIsValid) return current;
      return emptyAllocationPlanForStart(pathStartNodeId && visibleGraph.nodes[pathStartNodeId] ? pathStartNodeId : undefined);
    });
  }, [clearOptimizedRouteState, pathStartNodeId, setAllocationPlan, visibleGraph.nodes]);

  useEffect(() => {
    if (!savedRouteRestoration || consumedRestoration.current === savedRouteRestoration) return;
    consumedRestoration.current = savedRouteRestoration;
    if (!savedRouteRestoration.choice && !savedRouteRestoration.allocationScore) return;

    const visibleEdgeKeys = new Set(visibleGraph.edges.map(edge => treeEdgeKey(edge.from, edge.to)));
    const intact = savedRouteRestoration.pathStartNodeId === pathStartNodeId
      && allocationPlan.committedNodePath[0] === pathStartNodeId
      && sameAllocationPlan(allocationPlan, savedRouteRestoration.allocationPlan)
      && allocationPlanNodeIds(allocationPlan).every(nodeId => visibleGraph.nodes[nodeId])
      && [...allocationPlan.committedEdgeKeys, ...allocationPlan.previewEdgeKeys,
        ...(allocationPlan.previewHighlightEdgeKeys ?? [])].every(edgeKey => visibleEdgeKeys.has(edgeKey));
    const restoredChoice = intact && !savedRouteRestoration.allocationScore
      ? currentOptimizedRouteChoice(savedRouteRestoration.choice, currentScoreVersion) : undefined;
    setAppliedOptimizedRouteChoice?.(restoredChoice);
    if (savedRouteRestoration.allocationScore ? !intact || !allocationScore
      : savedRouteRestoration.choice?.preferenceScore !== undefined && !restoredChoice) {
      onSavedScoreNeedsRefresh?.(savedRouteRestoration.buildId);
    }
  }, [allocationPlan, pathStartNodeId, savedRouteRestoration, currentScoreVersion, allocationScore, onSavedScoreNeedsRefresh, setAppliedOptimizedRouteChoice, visibleGraph.nodes, visibleGraph.edges]);

  useEffect(() => {
    setBuildGoalNodeIds((current) => {
      const next = current.filter((nodeId) => {
        const node = visibleGraph.nodes[nodeId];
        return node && canAddBuildGoal(node, { allowAnyPassive: true });
      });
      return next.length === current.length ? current : next;
    });
  }, [setBuildGoalNodeIds, visibleGraph.nodes]);

  useEffect(() => {
    if (searchFocusedNodeId && !visibleGraph.nodes[searchFocusedNodeId]) {
      setSearchFocusedNodeId(undefined);
    }
  }, [searchFocusedNodeId, setSearchFocusedNodeId, visibleGraph.nodes]);
}

function sameAllocationPlan(left: AllocationPlan, right: AllocationPlan): boolean {
  const arrayKeys = ["committedNodePath", "committedEdgeKeys", "previewNodePath", "previewEdgeKeys",
    "previewRouteNodePath", "previewHighlightNodeIds", "previewHighlightEdgeKeys"] as const;
  return left.noAllocationPathNodeId === right.noAllocationPathNodeId
    && left.splitPersonality?.socketId === right.splitPersonality?.socketId
    && left.splitPersonality?.classId === right.splitPersonality?.classId
    && arrayKeys.every(key => {
      const leftValues = left[key] ?? [];
      const rightValues = right[key] ?? [];
      return leftValues.length === rightValues.length && leftValues.every((value, index) => value === rightValues[index]);
    });
}
