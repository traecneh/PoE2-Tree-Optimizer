import { act, renderHook, waitFor } from "@testing-library/react";
import { useCallback, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { sampleGraph } from "../tree/sampleGraph";
import type { TreeGraph } from "../tree/types";
import { currentPassiveScoringVersion, type OptimizedRouteChoice } from "../tree/optimizedRouteChoice";
import { optimizerTreeFingerprint } from "../tree/buildGoalsValidation";
import { emptyAllocationPlanForStart, type AllocationPlan } from "./allocationPlan";
import { useTreeStateCleanupEffects } from "./useTreeStateCleanupEffects";
import type { SavedRouteRestoration } from "./useSavedBuildWorkflow";

describe("useTreeStateCleanupEffects", () => {
  it("resets an invalid allocation plan to the visible path start", async () => {
    const { result, clearOptimizedRouteState } = renderCleanupHarness({
      initialAllocationPlan: {
        committedNodePath: ["missing_node"],
        committedEdgeKeys: [],
        previewNodePath: [],
        previewEdgeKeys: [],
        previewRouteNodePath: [],
      },
    });

    await waitFor(() => {
      expect(result.current.allocationPlan.committedNodePath).toEqual(["mercenary_start"]);
    });
    expect(clearOptimizedRouteState).toHaveBeenCalled();
  });

  it("preserves a valid allocation plan", async () => {
    const validPlan: AllocationPlan = {
      committedNodePath: ["mercenary_start", "projectile_damage"],
      committedEdgeKeys: ["mercenary_start::projectile_damage"],
      previewNodePath: [],
      previewEdgeKeys: [],
      previewRouteNodePath: [],
    };
    const { result } = renderCleanupHarness({ initialAllocationPlan: validPlan });

    await waitFor(() => {
      expect(result.current.allocationPlan).toBe(validPlan);
    });
  });

  it("filters missing and class-start build goals", async () => {
    const { result } = renderCleanupHarness({
      initialBuildGoalNodeIds: [
        "precise_shot",
        "mercenary_start",
        "missing_node",
        "projectile_damage",
      ],
    });

    await waitFor(() => {
      expect(result.current.buildGoalNodeIds).toEqual(["precise_shot", "projectile_damage"]);
    });
  });

  it("clears a focused search node when it is no longer visible", async () => {
    const { result } = renderCleanupHarness({ initialSearchFocusedNodeId: "missing_node" });

    await waitFor(() => {
      expect(result.current.searchFocusedNodeId).toBeUndefined();
    });
  });

  it("restores a saved score after tree cleanup, only once per explicit load", () => {
    const restoration = savedRouteRestoration();
    const props = { visibleGraph: sampleGraph, pathStartNodeId: "mercenary_start", savedRouteRestoration: restoration };
    const { result, rerender, onSavedScoreNeedsRefresh } = renderCleanupHarness({ ...props, initialAllocationPlan: restoration.allocationPlan });

    expect(result.current.appliedChoice).toEqual(restoration.choice);
    expect(onSavedScoreNeedsRefresh).not.toHaveBeenCalled();
    // A later visible-tree change must invalidate the badge, not replay the load.
    rerender({ ...props, visibleGraph: { ...sampleGraph, nodes: { ...sampleGraph.nodes } } });
    expect(result.current.appliedChoice).toBeUndefined();
    expect(onSavedScoreNeedsRefresh).not.toHaveBeenCalled();
    rerender({ ...props, savedRouteRestoration: savedRouteRestoration() });
    expect(result.current.appliedChoice).toEqual(restoration.choice);
    act(() => {
      result.current.setAppliedChoice(undefined);
      result.current.setAllocationPlan(emptyAllocationPlanForStart("mercenary_start"));
    });
    expect(result.current.appliedChoice).toBeUndefined();
    rerender({ ...props, savedRouteRestoration: savedRouteRestoration() });
    expect(result.current.appliedChoice).toBeUndefined();
  });

  it.each(["missing node", "missing edge", "changed start", "sanitized allocation", "changed preview"])(
    "does not restore a saved score with a %s", (scenario) => {
      const restoration = savedRouteRestoration();
      let graph = sampleGraph;
      let pathStartNodeId = "mercenary_start";
      let plan = restoration.allocationPlan;
      if (scenario === "missing node") {
        graph = { ...sampleGraph, nodes: { ...sampleGraph.nodes } };
        delete graph.nodes.projectile_damage;
      }
      if (scenario === "missing edge") graph = { ...sampleGraph, edges: [] };
      if (scenario === "changed start") pathStartNodeId = "other_start";
      if (scenario === "sanitized allocation") plan = emptyAllocationPlanForStart("mercenary_start");
      if (scenario === "changed preview") plan = { ...plan, previewNodePath: ["mercenary_start", "projectile_damage"] };
      const { result, rerender, onSavedScoreNeedsRefresh } = renderCleanupHarness({
        visibleGraph: graph, pathStartNodeId, initialAllocationPlan: plan, savedRouteRestoration: restoration,
      });
      expect(result.current.appliedChoice).toBeUndefined();
      expect(onSavedScoreNeedsRefresh).toHaveBeenCalledExactlyOnceWith("saved-score");
      // Fixing the graph later must not revive a previously rejected score.
      rerender({ visibleGraph: sampleGraph, pathStartNodeId: "mercenary_start", savedRouteRestoration: restoration });
      expect(result.current.appliedChoice).toBeUndefined();
      expect(onSavedScoreNeedsRefresh).toHaveBeenCalledTimes(1);
    },
  );

  it("keeps legacy saved builds without route metadata badge-free", () => {
    const restoration = savedRouteRestoration();
    restoration.choice = undefined;
    const { result, onSavedScoreNeedsRefresh } = renderCleanupHarness({ savedRouteRestoration: restoration, initialAllocationPlan: restoration.allocationPlan });
    expect(result.current.appliedChoice).toBeUndefined();
    expect(onSavedScoreNeedsRefresh).not.toHaveBeenCalled();
  });

  it("does not request a score refresh for a saved Shortest route", () => {
    const restoration = savedRouteRestoration();
    delete restoration.choice!.preferenceScore;
    delete restoration.choice!.baselinePointCost;
    delete restoration.choice!.scoreVersion;
    const { result, onSavedScoreNeedsRefresh } = renderCleanupHarness({ savedRouteRestoration: restoration, initialAllocationPlan: restoration.allocationPlan });
    expect(result.current.appliedChoice).toEqual(restoration.choice);
    expect(onSavedScoreNeedsRefresh).not.toHaveBeenCalled();
  });

  it.each(["legacy", "patch", "tree data", "scorer"])("loads the allocation without a misleading %s score", reason => {
    const restoration = savedRouteRestoration();
    const version = restoration.choice!.scoreVersion!;
    if (reason === "legacy") delete restoration.choice!.scoreVersion;
    if (reason === "patch") version.treeVersion = "old-patch";
    if (reason === "tree data") version.treeFingerprint = "tree-v1-old-data";
    if (reason === "scorer") version.scoringVersion += 1;
    const { result, rerender, onSavedScoreNeedsRefresh } = renderCleanupHarness({ savedRouteRestoration: restoration, initialAllocationPlan: restoration.allocationPlan });
    expect(result.current.allocationPlan).toEqual(restoration.allocationPlan);
    expect(result.current.appliedChoice).toBeUndefined();
    expect(restoration.choice?.preferenceScore).toBe(4.2);
    expect(onSavedScoreNeedsRefresh).toHaveBeenCalledExactlyOnceWith("saved-score");
    rerender({ visibleGraph: sampleGraph, pathStartNodeId: "mercenary_start", savedRouteRestoration: restoration });
    expect(onSavedScoreNeedsRefresh).toHaveBeenCalledTimes(1);
  });
});

function savedRouteRestoration(): SavedRouteRestoration {
  return {
    buildId: "saved-score",
    choice: { routeIndex: 0, routeNumber: 1, routeCount: 2, pointCost: 1, pointDeltaFromBest: 0,
      pointCostRouteNumber: 1, pointCostRouteCount: 2, preferenceScore: 4.2, baselinePointCost: 1,
      scoreVersion: { treeVersion: sampleGraph.gameVersion, treeFingerprint: optimizerTreeFingerprint(sampleGraph), scoringVersion: currentPassiveScoringVersion } },
    pathStartNodeId: "mercenary_start",
    allocationPlan: { ...emptyAllocationPlanForStart("mercenary_start"),
      committedNodePath: ["mercenary_start", "projectile_damage"], committedEdgeKeys: ["mercenary_start::projectile_damage"] },
  };
}

type CleanupHarnessOptions = {
  visibleGraph?: TreeGraph;
  pathStartNodeId?: string;
  initialAllocationPlan?: AllocationPlan;
  initialBuildGoalNodeIds?: string[];
  initialSearchFocusedNodeId?: string;
  savedRouteRestoration?: SavedRouteRestoration;
};

function renderCleanupHarness({
  visibleGraph = sampleGraph,
  pathStartNodeId = "mercenary_start",
  initialAllocationPlan = emptyAllocationPlanForStart("mercenary_start"),
  initialBuildGoalNodeIds = [],
  initialSearchFocusedNodeId,
  savedRouteRestoration,
}: CleanupHarnessOptions) {
  const clearOptimizedRouteState = vi.fn();
  const onSavedScoreNeedsRefresh = vi.fn();
  const { result, rerender } = renderHook(({ visibleGraph, pathStartNodeId, savedRouteRestoration }) => {
    const [allocationPlan, setAllocationPlan] = useState<AllocationPlan>(initialAllocationPlan);
    const [appliedChoice, setAppliedChoice] = useState<OptimizedRouteChoice>();
    const clearRoute = useCallback(() => {
      clearOptimizedRouteState();
      setAppliedChoice(undefined);
    }, []);
    const [buildGoalNodeIds, setBuildGoalNodeIds] = useState<string[]>(initialBuildGoalNodeIds);
    const [searchFocusedNodeId, setSearchFocusedNodeId] = useState<string | undefined>(initialSearchFocusedNodeId);

    useTreeStateCleanupEffects({
      visibleGraph,
      pathStartNodeId,
      allocationPlan,
      setAllocationPlan,
      savedRouteRestoration,
      currentScoreVersion: { treeVersion: visibleGraph.gameVersion, treeFingerprint: optimizerTreeFingerprint(visibleGraph), scoringVersion: currentPassiveScoringVersion },
      onSavedScoreNeedsRefresh,
      setAppliedOptimizedRouteChoice: setAppliedChoice,
      clearOptimizedRouteState: clearRoute,
      setBuildGoalNodeIds,
      searchFocusedNodeId,
      setSearchFocusedNodeId,
    });

    return { allocationPlan, setAllocationPlan, appliedChoice, setAppliedChoice, buildGoalNodeIds, searchFocusedNodeId };
  }, { initialProps: { visibleGraph, pathStartNodeId, savedRouteRestoration } });

  return { result, rerender, clearOptimizedRouteState, onSavedScoreNeedsRefresh };
}
