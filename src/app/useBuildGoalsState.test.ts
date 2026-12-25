import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import type { AllocationPlan } from "./allocationPlan";
import type { BuildGoalsOptimizeRequest, BuildGoalsOptimizeResult } from "../tree/buildGoalsOptimizer";
import type { BuildGoalsOptimizationCallbacks, BuildGoalsOptimizationRun } from "../tree/buildGoalsOptimizerClient";
import type { TreeGraph } from "../tree/types";
import { useBuildGoalsState } from "./useBuildGoalsState";
import { optimizerTreeFingerprint } from "../tree/buildGoalsValidation";
import { optimizeBuildGoals } from "../tree/buildGoalsOptimizer";
import { optimizeWeightedBuildGoals } from "../tree/weightedBuildGoalsOptimizer";
import type { AttributeBaseline } from "../tree/attributeTargets";
import { currentPassiveScoringVersion } from "../tree/optimizedRouteChoice";

describe("useBuildGoalsState", () => {
  it("defers hashing while browsing and serializes the correct version for each graph", () => {
    const first = fixtureGraph();
    const next = fixtureGraph();
    next.nodes.start.name = "Changed start";
    const plan = fixtureAllocationPlan();
    const stats = first.nodes.start.stats;
    const read = vi.fn(() => stats);
    Object.defineProperty(first.nodes.start, "stats", { get: read });
    const { result, rerender } = renderHook((visibleGraph: TreeGraph) =>
      useBuildGoalsState({ visibleGraph, allocationPlan: plan, setAllocationPlan: vi.fn() }),
    { initialProps: first });
    expect(read).not.toHaveBeenCalled();
    const original = structuredClone(result.current.currentScoreVersion);
    expect(read).toHaveBeenCalledOnce();
    expect(result.current.allocationScoreInputs.scoreVersion.treeFingerprint).toBe(original.treeFingerprint);
    expect(read).toHaveBeenCalledOnce();
    expect(original.treeFingerprint).toBe(optimizerTreeFingerprint(first));
    rerender(next);
    expect(result.current.currentScoreVersion.treeFingerprint).toBe(optimizerTreeFingerprint(next));
    expect(result.current.currentScoreVersion.treeFingerprint).not.toBe(original.treeFingerprint);
  });

  it.each(["before result", "running preview", "finished preview", "cancelled preview"])("discards an optimizer's %s without committing its manual base or accepting late results", async stage => {
    const runner = controlledRunner();
    const committed = ["start", "mid"], committedEdges = ["mid::start"];
    const initial: AllocationPlan = { ...fixtureAllocationPlan(), committedNodePath: committed, committedEdgeKeys: committedEdges,
      previewNodePath: ["start", "mid", "goal-a"], previewEdgeKeys: ["mid::start", "goal-a::mid"], previewRouteNodePath: ["mid", "goal-a"] };
    const { result } = renderHook(() => {
      const [allocationPlan, setAllocationPlan] = useState(initial);
      return { allocationPlan, goals: useBuildGoalsState({ visibleGraph: fixtureGraph(), allocationPlan, setAllocationPlan, runOptimization: runner.run }) };
    });
    act(() => result.current.goals.addBuildGoal("goal-b"));
    act(() => result.current.goals.optimizeBuildGoalsRoute());
    const found = optimizeBuildGoals(runner.run.mock.calls[0][0]);
    if (stage !== "before result") act(() => runner.progress(found));
    if (stage === "finished preview") await act(async () => runner.complete(found));
    if (stage === "cancelled preview") act(() => result.current.goals.cancelBuildGoalsOptimization());
    expect(result.current.goals.canDiscardPreview).toBe(true);
    const settings = result.current.goals.optimizerSettings;
    act(() => { expect(result.current.goals.discardPreview()).toBe(true); });
    expect(result.current.allocationPlan.committedNodePath).toBe(committed);
    expect(result.current.allocationPlan.committedEdgeKeys).toBe(committedEdges);
    expect(result.current.allocationPlan.previewNodePath).toEqual([]);
    expect(result.current.allocationPlan.previewEdgeKeys).toEqual([]);
    expect(result.current.allocationPlan.previewRouteNodePath).toEqual([]);
    expect(result.current.allocationPlan.previewHighlightNodeIds).toBeUndefined();
    expect(result.current.goals.buildGoalNodeIds).toEqual(["goal-b"]);
    expect(result.current.goals.optimizerSettings).toBe(settings);
    expect(result.current.goals.routeCandidateSummaries).toEqual([]);
    expect(result.current.goals.buildGoalStatus.kind).toBe("idle");
    expect(result.current.goals.canDiscardPreview).toBe(false);
    await act(async () => { runner.progress(found); runner.complete(found); });
    expect(result.current.allocationPlan.committedNodePath).toBe(committed);
    expect(result.current.allocationPlan.previewNodePath).toEqual([]);
    expect(result.current.goals.optimizedPreview).toBeUndefined();
    act(() => result.current.goals.updateOptimizerSettings({ mode: "weighted", extraPointBudget: 0, preferences: [{ id: "attributes", weight: 3 }] }));
    expect(result.current.allocationPlan.previewNodePath).toEqual([]);
    expect(result.current.goals.canRefreshAllocationScore).toBe(true);
  });

  it("discards a zero-added-point optimized preview and enables tree scoring", async () => {
    const plan = { ...fixtureAllocationPlan(), committedNodePath: ["start", "mid", "goal-a"], committedEdgeKeys: ["mid::start", "goal-a::mid"] };
    const runOptimization = vi.fn((request: BuildGoalsOptimizeRequest) => ({
      promise: Promise.resolve(optimizeWeightedBuildGoals(request, undefined, { maxIterations: 3 })), cancel: vi.fn(),
    }));
    const { result } = renderHook(() => {
      const [allocationPlan, setAllocationPlan] = useState(plan);
      return { allocationPlan, goals: useBuildGoalsState({ visibleGraph: fixtureGraph(), allocationPlan, setAllocationPlan, runOptimization }) };
    });
    act(() => result.current.goals.updateOptimizerSettings({ mode: "weighted", extraPointBudget: 0, preferences: [{ id: "attributes", weight: 3 }] }));
    act(() => result.current.goals.addBuildGoal("goal-a"));
    await act(async () => result.current.goals.optimizeBuildGoalsRoute());
    expect(result.current.goals.optimizedPreview?.pointCost).toBe(0);
    expect(result.current.goals.canApplyOptimizedRoute).toBe(false);
    act(() => { expect(result.current.goals.discardPreview()).toBe(true); });
    expect(result.current.allocationPlan.committedNodePath).toBe(plan.committedNodePath);
    expect(result.current.allocationPlan.committedEdgeKeys).toBe(plan.committedEdgeKeys);
    expect(result.current.goals.canRefreshAllocationScore).toBe(true);
  });

  it("does nothing when there is no preview or active optimizer", () => {
    const setAllocationPlan = vi.fn();
    const { result } = renderHook(() => useBuildGoalsState({ visibleGraph: fixtureGraph(), allocationPlan: fixtureAllocationPlan(), setAllocationPlan }));
    act(() => { expect(result.current.discardPreview()).toBe(false); });
    expect(setAllocationPlan).not.toHaveBeenCalled();
  });

  it("refreshes the committed tree score without a worker, path change, goal change or budget change", () => {
    const graph = fixtureGraph();
    graph.nodes.mid.stats = ["+10 to Strength"];
    graph.nodes["goal-a"].stats = ["7% increased Attributes"];
    const plan = { ...fixtureAllocationPlan(), committedNodePath: ["start", "mid", "goal-a"], committedEdgeKeys: ["mid::start", "goal-a::mid"] };
    const setAllocationPlan = vi.fn(), runOptimization = vi.fn();
    const { result, rerender } = renderHook(({ baseline }) => useBuildGoalsState({ visibleGraph: graph, allocationPlan: plan,
      setAllocationPlan, runOptimization, attributeBaseline: baseline, weaponSetAllocationNodeIds: { 1: ["alt"], 2: ["same-cost"] } }),
      { initialProps: { baseline: { strength: 100 } } });
    act(() => {
      result.current.updateOptimizerSettings({ mode: "weighted", extraPointBudget: 7, preferences: [{ id: "attributes", weight: 3 }] });
      result.current.addBuildGoal("goal-b");
    });
    const settings = result.current.optimizerSettings;
    act(() => { expect(result.current.refreshAllocationScore()).toBe(true); });
    expect(result.current.allocationScore?.score).toBeCloseTo(10.62);
    expect(result.current.allocationScore?.pointCost).toBe(2);
    expect(result.current.optimizerSettings).toBe(settings);
    expect(result.current.buildGoalNodeIds).toEqual(["goal-b"]);
    expect(setAllocationPlan).not.toHaveBeenCalled();
    expect(runOptimization).not.toHaveBeenCalled();
    rerender({ baseline: { strength: 200 } });
    expect(result.current.allocationScore).toBeUndefined();
    act(() => { expect(result.current.refreshAllocationScore()).toBe(true); });
    expect(result.current.allocationScore?.score).toBeCloseTo(14.82);
    expect(setAllocationPlan).not.toHaveBeenCalled();
    expect(runOptimization).not.toHaveBeenCalled();
  });

  it.each(["manual preview", "optimizer running"])("does not refresh during an %s", scenario => {
    const runner = controlledRunner();
    const initial = { ...fixtureAllocationPlan(), committedNodePath: ["start", "mid"], committedEdgeKeys: ["mid::start"],
      ...(scenario === "manual preview" ? { previewNodePath: ["start", "mid", "goal-a"], previewEdgeKeys: ["mid::start", "goal-a::mid"] } : {}) };
    const { result } = renderHook(() => {
      const [allocationPlan, setAllocationPlan] = useState(initial);
      return { allocationPlan, goals: useBuildGoalsState({ visibleGraph: fixtureGraph(), allocationPlan, setAllocationPlan, runOptimization: runner.run }) };
    });
    act(() => result.current.goals.updateOptimizerSettings({ mode: "weighted", extraPointBudget: 0, preferences: [{ id: "attributes", weight: 3 }] }));
    if (scenario === "optimizer running") {
      act(() => result.current.goals.addBuildGoal("goal-a"));
      act(() => result.current.goals.optimizeBuildGoalsRoute());
    }
    const before = result.current.allocationPlan;
    act(() => { expect(result.current.goals.refreshAllocationScore()).toBe(false); });
    expect(result.current.allocationPlan).toBe(before);
    expect(result.current.goals.allocationScore).toBeUndefined();
  });

  it("stamps applied scores and hides them after a same-patch tree correction without changing allocations", async () => {
    const { result } = renderHook(() => {
      const [visibleGraph, setGraph] = useState(fixtureGraph);
      const [allocationPlan, setAllocationPlan] = useState(fixtureAllocationPlan);
      return { allocationPlan, setGraph, goals: useBuildGoalsState({ visibleGraph, allocationPlan, setAllocationPlan,
        runOptimization: request => ({ promise: Promise.resolve(optimizeWeightedBuildGoals(request, undefined, { maxIterations: 3 })), cancel: vi.fn() }) }) };
    });
    act(() => {
      result.current.goals.updateOptimizerSettings({ mode: "weighted", extraPointBudget: 0, preferences: [{ id: "attributes", weight: 3 }] });
      result.current.goals.addBuildGoal("goal-a");
    });
    await act(async () => result.current.goals.optimizeBuildGoalsRoute());
    act(() => result.current.goals.applyOptimizedRoute());
    expect(result.current.goals.appliedOptimizedRouteChoice).toMatchObject({
      preferenceScore: expect.any(Number), scoreVersion: { treeVersion: fixtureGraph().gameVersion,
        treeFingerprint: optimizerTreeFingerprint(fixtureGraph()), scoringVersion: currentPassiveScoringVersion },
    });
    const allocation = result.current.allocationPlan;
    act(() => result.current.setGraph(graph => ({ ...graph, nodes: { ...graph.nodes,
      mid: { ...graph.nodes.mid, stats: ["+10 to Strength"] },
    } })));
    expect(result.current.goals.appliedOptimizedRouteChoice).toBeUndefined();
    expect(result.current.allocationPlan).toBe(allocation);
  });

  it("sends Base/gear only for weighted Attributes, rolls back stale previews and ignores late messages", async () => {
    const runner = controlledRunner();
    const { result, rerender } = renderHook(({ baseline }: { baseline?: AttributeBaseline }) => {
      const [allocationPlan, setAllocationPlan] = useState(fixtureAllocationPlan());
      return { allocationPlan, goals: useBuildGoalsState({ visibleGraph: fixtureGraph(), allocationPlan, setAllocationPlan,
        attributeBaseline: baseline, runOptimization: runner.run }) };
    }, { initialProps: { baseline: { strength: 100 } } });
    act(() => result.current.goals.updateOptimizerSettings({ mode: "weighted", extraPointBudget: 0, preferences: [{ id: "attributes", weight: 3 }] }));
    act(() => result.current.goals.addBuildGoal("goal-a"));
    act(() => result.current.goals.optimizeBuildGoalsRoute());
    const request = runner.run.mock.calls[0][0];
    expect(request.attributeBaseline).toEqual({ strength: 100 });
    const progress = optimizeWeightedBuildGoals(request, undefined, { maxIterations: 3 });
    act(() => runner.progress(progress));
    expect(result.current.goals.canApplyOptimizedRoute).toBe(true);
    expect(result.current.allocationPlan.previewNodePath.length).toBeGreaterThan(1);
    rerender({ baseline: { strength: 200 } });
    expect(runner.run.mock.results[0].value.cancel).toHaveBeenCalled();
    expect(result.current.allocationPlan).toEqual(fixtureAllocationPlan());
    expect(result.current.goals.canApplyOptimizedRoute).toBe(false);
    await act(async () => { runner.progress(progress); runner.complete(progress); });
    expect(result.current.goals.canApplyOptimizedRoute).toBe(false);
    act(() => result.current.goals.optimizeBuildGoalsRoute());
    expect(runner.run.mock.calls[1][0].attributeBaseline).toEqual({ strength: 200 });
    act(() => result.current.goals.updateOptimizerSettings({ mode: "shortest", extraPointBudget: 0, preferences: [{ id: "attributes", weight: 3 }] }));
    act(() => result.current.goals.optimizeBuildGoalsRoute());
    expect(runner.run.mock.calls[2][0]).not.toHaveProperty("attributeBaseline");
    act(() => result.current.goals.updateOptimizerSettings({ mode: "weighted", extraPointBudget: 0, preferences: [{ id: "energyShield", weight: 3 }] }));
    act(() => result.current.goals.optimizeBuildGoalsRoute());
    expect(runner.run.mock.calls[3][0]).not.toHaveProperty("attributeBaseline");
    const cancel = runner.run.mock.results[3].value.cancel;
    rerender({ baseline: { strength: 300 } });
    expect(cancel).not.toHaveBeenCalled();
  });

  it.each(["spell-totem","ancestral-warrior-totem","mirage-archer","cast-on-critical","blasphemy","feral-invocation"])("passes %s's selected source to workers and cancels stale work on change", focusSkillId => {
    const cancel = vi.fn();
    const runOptimization = vi.fn((_request: BuildGoalsOptimizeRequest): BuildGoalsOptimizationRun => ({
      promise: new Promise<BuildGoalsOptimizeResult>(() => undefined), cancel,
    }));
    const { result } = renderHook(() => useBuildGoalsState({
      visibleGraph: fixtureGraph(), allocationPlan: fixtureAllocationPlan(), setAllocationPlan: vi.fn(), runOptimization,
    }));
    const first = focusSkillId === "blasphemy" ? "enfeeble" : focusSkillId === "feral-invocation" ? "maul" : focusSkillId === "mirage-archer" ? "lightning-arrow" : ["spell-totem","cast-on-critical"].includes(focusSkillId) ? "fireball" : "armour-breaker";
    const next = focusSkillId === "blasphemy" ? "despair" : focusSkillId === "feral-invocation" ? "lunar-assault" : focusSkillId === "mirage-archer" ? "ice-shot" : ["spell-totem","cast-on-critical"].includes(focusSkillId) ? "contagion" : "sunder";
    act(() => result.current.updateOptimizerSettings({ mode: "weighted", focusSkillId, socketedProxySkillId: first,
      extraPointBudget: 1, preferences: [{ id: "totemDamage", weight: 3 }] }));
    act(() => result.current.addBuildGoal("goal-a"));
    act(() => result.current.optimizeBuildGoalsRoute());
    expect(runOptimization.mock.calls[0][0]).toMatchObject({ mode: "weighted", focusSkillId, socketedProxySkillId: first });
    act(() => result.current.updateOptimizerSettings({ ...result.current.optimizerSettings, socketedProxySkillId: next }));
    expect(cancel).toHaveBeenCalled();
    act(() => result.current.optimizeBuildGoalsRoute());
    expect(runOptimization.mock.calls[1][0].socketedProxySkillId).toBe(next);
    act(() => result.current.updateOptimizerSettings({ ...result.current.optimizerSettings, mode: "shortest" }));
    act(() => result.current.optimizeBuildGoalsRoute());
    expect(runOptimization.mock.calls[2][0]).not.toHaveProperty("socketedProxySkillId");
  });

  it("sends the socketed Grenade to weighted workers and clears stale candidates when it changes", () => {
    const cancel = vi.fn();
    const runOptimization = vi.fn((_request: BuildGoalsOptimizeRequest): BuildGoalsOptimizationRun => ({
      promise: new Promise<BuildGoalsOptimizeResult>(() => undefined), cancel,
    }));
    const { result } = renderHook(() => useBuildGoalsState({
      visibleGraph: fixtureGraph(), allocationPlan: fixtureAllocationPlan(), setAllocationPlan: vi.fn(), runOptimization,
    }));
    act(() => result.current.updateOptimizerSettings({ mode: "weighted", focusSkillId: "mortar-cannon", socketedGrenadeId: "explosive-grenade",
      extraPointBudget: 1, preferences: [{ id: "totemDamage", weight: 3 }] }));
    act(() => result.current.addBuildGoal("goal-a"));
    act(() => result.current.optimizeBuildGoalsRoute());
    expect(runOptimization.mock.calls[0][0]).toMatchObject({ mode: "weighted", focusSkillId: "mortar-cannon", socketedGrenadeId: "explosive-grenade" });
    act(() => result.current.updateOptimizerSettings({ ...result.current.optimizerSettings, socketedGrenadeId: "gas-grenade" }));
    expect(cancel).toHaveBeenCalled();
    act(() => result.current.optimizeBuildGoalsRoute());
    expect(runOptimization.mock.calls[1][0].socketedGrenadeId).toBe("gas-grenade");
    act(() => result.current.updateOptimizerSettings({ ...result.current.optimizerSettings, mode: "shortest" }));
    act(() => result.current.optimizeBuildGoalsRoute());
    expect(runOptimization.mock.calls[2][0]).not.toHaveProperty("socketedGrenadeId");
  });

  it("passes the reviewed focus to weighted workers, but leaves shortest request shape unchanged", () => {
    const runOptimization = vi.fn((_request: BuildGoalsOptimizeRequest): BuildGoalsOptimizationRun => ({
      promise: new Promise<BuildGoalsOptimizeResult>(() => undefined), cancel: vi.fn(),
    }));
    const { result } = renderHook(() => useBuildGoalsState({
      visibleGraph: fixtureGraph(), allocationPlan: fixtureAllocationPlan(), setAllocationPlan: vi.fn(), runOptimization,
    }));
    act(() => result.current.updateOptimizerSettings({ mode: "weighted", focusSkillId: "spark", supportGemIds: ["controlled-destruction"], extraPointBudget: 0,
      preferences: [{ id: "projectileSpeed", weight: 3 }] }));
    act(() => result.current.addBuildGoal("goal-a"));
    act(() => result.current.optimizeBuildGoalsRoute());
    expect(runOptimization.mock.calls[0][0]).toMatchObject({ mode: "weighted", focusSkillId: "spark", preferences: [{ id: "projectileSpeed", weight: 3 }] });
    expect(runOptimization.mock.calls[0][0].supportGemIds).toEqual(["controlled-destruction"]);
    act(() => result.current.updateOptimizerSettings({ ...result.current.optimizerSettings, mode: "shortest" }));
    act(() => result.current.optimizeBuildGoalsRoute());
    expect(runOptimization.mock.calls[1][0]).not.toHaveProperty("focusSkillId");
    expect(runOptimization.mock.calls[1][0]).not.toHaveProperty("preferences");
    expect(runOptimization.mock.calls[1][0]).not.toHaveProperty("supportGemIds");
  });
  it("passes the weapon-set-adjusted main limit for all-available weighted requests", () => {
    const runOptimization = vi.fn((_request: BuildGoalsOptimizeRequest): BuildGoalsOptimizationRun => ({
      promise: new Promise<BuildGoalsOptimizeResult>(() => undefined), cancel: vi.fn(),
    }));
    const { result } = renderHook(() => useBuildGoalsState({
      visibleGraph: fixtureGraph(), allocationPlan: fixtureAllocationPlan(), setAllocationPlan: vi.fn(),
      mainPointLimit: 99, runOptimization,
    }));
    act(() => result.current.updateOptimizerSettings({ mode: "weighted", pointBudgetMode: "all-available", extraPointBudget: 5, preferences: [{ id: "life", weight: 1 }] }));
    act(() => result.current.addBuildGoal("goal-a"));
    act(() => result.current.optimizeBuildGoalsRoute());
    expect(runOptimization.mock.calls[0][0]).toMatchObject({ mode: "weighted", pointBudgetMode: "all-available", totalPointLimit: 99 });
  });

  it("adds, merges, toggles, removes, and clears build goal ids", () => {
    const { result } = renderHook(() => useBuildGoalsState({
      visibleGraph: fixtureGraph(),
      allocationPlan: fixtureAllocationPlan(),
      setAllocationPlan: () => undefined,
    }));

    act(() => {
      result.current.addBuildGoal("goal-a");
      result.current.addBuildGoal("goal-a");
      result.current.addBuildGoals(["goal-b", "goal-c", "goal-b"]);
    });

    expect(result.current.buildGoalNodeIds).toEqual(["goal-a", "goal-b", "goal-c"]);
    expect(result.current.buildGoalNodeIdSet.has("goal-b")).toBe(true);

    act(() => {
      result.current.toggleBuildGoal("goal-b");
    });
    expect(result.current.buildGoalNodeIds).toEqual(["goal-a", "goal-c"]);

    act(() => {
      result.current.toggleBuildGoal("goal-b");
    });
    expect(result.current.buildGoalNodeIds).toEqual(["goal-a", "goal-c", "goal-b"]);

    act(() => {
      result.current.removeBuildGoal("goal-a");
    });
    expect(result.current.buildGoalNodeIds).toEqual(["goal-c", "goal-b"]);

    act(() => {
      result.current.clearBuildGoals();
    });
    expect(result.current.buildGoalNodeIds).toEqual([]);
  });

  it("runs optimization, previews route candidates, reports route details, and applies the selected route", async () => {
    let progressCallback: ((result: BuildGoalsOptimizeResult) => void) | undefined;
    let resolveRun: ((result: BuildGoalsOptimizeResult) => void) | undefined;
    const cancel = vi.fn();
    const runOptimization = vi.fn((
      request: BuildGoalsOptimizeRequest,
      callbacks: BuildGoalsOptimizationCallbacks = {},
    ): BuildGoalsOptimizationRun => {
      progressCallback = callbacks.onProgress;
      return {
        promise: new Promise((resolve) => {
          resolveRun = resolve;
        }),
        cancel,
      };
    });

    const { result } = renderHook(() => {
      const [allocationPlan, setAllocationPlan] = useState<AllocationPlan>(fixtureAllocationPlan());
      return {
        allocationPlan,
        buildGoals: useBuildGoalsState({
          visibleGraph: fixtureGraph(),
          allocationPlan,
          setAllocationPlan,
          runOptimization,
        }),
      };
    });

    act(() => {
      result.current.buildGoals.addBuildGoals(["goal-a", "goal-b"]);
    });
    act(() => {
      result.current.buildGoals.optimizeBuildGoalsRoute();
    });

    expect(runOptimization).toHaveBeenCalledWith({
      graph: fixtureGraph(),
      baseNodeIds: ["start"],
      baseEdgeKeys: [],
      goalNodeIds: ["goal-a", "goal-b"],
      mode: "shortest",
      allocationPool: "main",
      totalPointLimit: 123,
      weaponSets: undefined,
      rootNodeId: "start",
      treeFingerprint: expect.any(String),
      visibility: { selectedAscendancyId: undefined, allocatedAscendancyNodeIds: undefined },
    }, { onProgress: expect.any(Function) });
    expect(result.current.buildGoals.buildGoalStatus).toEqual({ kind: "running" });

    act(() => {
      progressCallback?.(successResult("progress-route", 3, [routeCandidate("progress", 3, ["start", "mid", "goal-a", "goal-b"])]));
    });

    expect(result.current.buildGoals.buildGoalStatus).toMatchObject({
      kind: "running",
      pointCost: 3,
    });
    expect(result.current.allocationPlan.previewNodePath).toEqual(["start", "mid", "goal-a", "goal-b"]);
    expect(result.current.allocationPlan.previewHighlightNodeIds).toEqual(["mid", "goal-a", "goal-b"]);

    await act(async () => {
      resolveRun?.(successResult("complete-route", 3, [
        routeCandidate("first", 3, ["start", "mid", "goal-a", "goal-b"]),
        routeCandidate("same-cost", 3, ["start", "same-cost", "goal-a", "goal-b"]),
        routeCandidate("second", 5, ["start", "alt", "alt-mid", "alt-end", "goal-b", "goal-a"]),
      ]));
    });

    expect(result.current.buildGoals.buildGoalStatus).toMatchObject({
      kind: "success",
      pointCost: 3,
    });
    expect(result.current.buildGoals.routeCandidateCount).toBe(3);
    expect(result.current.buildGoals.routeCandidateSummaries).toEqual([
      { index: 0, pointCost: 3, pointCostRouteNumber: 1, pointCostRouteCount: 2 },
      { index: 1, pointCost: 3, pointCostRouteNumber: 2, pointCostRouteCount: 2 },
      { index: 2, pointCost: 5, pointCostRouteNumber: 1, pointCostRouteCount: 1 },
    ]);
    expect(result.current.buildGoals.selectedRouteCandidate).toEqual({
      index: 0,
      pointCost: 3,
      pointCostRouteNumber: 1,
      pointCostRouteCount: 2,
    });
    expect(result.current.buildGoals.selectedRouteDetails).toMatchObject({
      pointCost: 3,
      pointDeltaFromBest: 0,
      addedNodeCount: 3,
      selectedOnlyNodeNames: [],
      bestOnlyNodeNames: [],
      selectedOnlyEdgeCount: 0,
      bestOnlyEdgeCount: 0,
    });
    expect(result.current.allocationPlan.previewNodePath).toEqual(["start", "mid", "goal-a", "goal-b"]);

    act(() => {
      result.current.buildGoals.selectOptimizedRoute(1);
    });

    expect(result.current.buildGoals.optimizedRouteIndex).toBe(1);
    expect(result.current.buildGoals.selectedRouteCandidate).toEqual({
      index: 1,
      pointCost: 3,
      pointCostRouteNumber: 2,
      pointCostRouteCount: 2,
    });
    expect(result.current.buildGoals.selectedRouteDetails).toMatchObject({
      pointCost: 3,
      pointDeltaFromBest: 0,
      addedNodeCount: 3,
      selectedOnlyNodeNames: ["Same Cost"],
      bestOnlyNodeNames: ["Mid"],
      selectedOnlyEdgeCount: 2,
      bestOnlyEdgeCount: 2,
    });
    expect(result.current.allocationPlan.previewNodePath).toEqual(["start", "same-cost", "goal-a", "goal-b"]);

    act(() => {
      result.current.buildGoals.selectOptimizedRoute(2);
    });

    expect(result.current.buildGoals.selectedRouteCandidate).toEqual({
      index: 2,
      pointCost: 5,
      pointCostRouteNumber: 1,
      pointCostRouteCount: 1,
    });
    expect(result.current.buildGoals.selectedRouteDetails).toMatchObject({
      pointCost: 5,
      pointDeltaFromBest: 2,
      addedNodeCount: 5,
      selectedOnlyNodeNames: ["Alt", "Alt Mid", "Alt End"],
      bestOnlyNodeNames: ["Mid"],
      selectedOnlyEdgeCount: 4,
      bestOnlyEdgeCount: 2,
    });
    expect(result.current.allocationPlan.previewNodePath).toEqual(["start", "alt", "alt-mid", "alt-end", "goal-b", "goal-a"]);

    act(() => {
      result.current.buildGoals.applyOptimizedRoute();
    });

    expect(result.current.allocationPlan.committedNodePath).toEqual(["start", "alt", "alt-mid", "alt-end", "goal-b", "goal-a"]);
    expect(result.current.allocationPlan.previewNodePath).toEqual([]);
    expect(result.current.buildGoals.buildGoalStatus).toEqual({ kind: "already-reached" });
    expect(result.current.buildGoals.appliedOptimizedRouteChoice).toEqual({
      routeIndex: 2,
      routeNumber: 3,
      routeCount: 3,
      pointCost: 5,
      pointDeltaFromBest: 2,
      pointCostRouteNumber: 1,
      pointCostRouteCount: 1,
    });
    expect(cancel).toHaveBeenCalledTimes(0);
  });

  it("cancels running optimization and ignores stale completion", async () => {
    let resolveRun: ((result: BuildGoalsOptimizeResult) => void) | undefined;
    const cancel = vi.fn();
    const runOptimization = vi.fn((
      _request: BuildGoalsOptimizeRequest,
      _callbacks: BuildGoalsOptimizationCallbacks = {},
    ): BuildGoalsOptimizationRun => ({
      promise: new Promise((resolve) => {
        resolveRun = resolve;
      }),
      cancel,
    }));
    const { result } = renderHook(() => {
      const [allocationPlan, setAllocationPlan] = useState<AllocationPlan>(fixtureAllocationPlan());
      return useBuildGoalsState({
        visibleGraph: fixtureGraph(),
        allocationPlan,
        setAllocationPlan,
        runOptimization,
      });
    });

    act(() => {
      result.current.addBuildGoal("goal-a");
    });
    act(() => {
      result.current.optimizeBuildGoalsRoute();
    });
    act(() => {
      result.current.cancelBuildGoalsOptimization();
    });

    expect(cancel).toHaveBeenCalledTimes(1);
    expect(result.current.buildGoalStatus).toEqual({ kind: "cancelled" });

    await act(async () => {
      resolveRun?.(successResult("late-route", 2));
    });

    expect(result.current.buildGoalStatus).toEqual({ kind: "cancelled" });
  });

  it("does not preview or apply malformed progress, including a missing required goal", () => {
    const runner = controlledRunner();
    const { result } = renderHook(() => {
      const [allocationPlan, setAllocationPlan] = useState(fixtureAllocationPlan());
      return { allocationPlan, goals: useBuildGoalsState({ visibleGraph: fixtureGraph(), allocationPlan, setAllocationPlan, runOptimization: runner.run }) };
    });
    act(() => result.current.goals.addBuildGoals(["goal-a", "goal-b"]));
    act(() => result.current.goals.optimizeBuildGoalsRoute());
    act(() => runner.progress(successResult("incomplete", 2)));
    expect(result.current.goals.buildGoalStatus.kind).toBe("error");
    expect(result.current.goals.canApplyOptimizedRoute).toBe(false);
    act(() => result.current.goals.applyOptimizedRoute());
    expect(result.current.allocationPlan).toEqual(fixtureAllocationPlan());
  });

  it("rejects a malformed alternative even when the best result is valid", async () => {
    const runner = controlledRunner();
    const { result } = renderHook(() => {
      const [allocationPlan, setAllocationPlan] = useState(fixtureAllocationPlan());
      return { allocationPlan, goals: useBuildGoalsState({ visibleGraph: fixtureGraph(), allocationPlan, setAllocationPlan, runOptimization: runner.run }) };
    });
    act(() => result.current.goals.addBuildGoal("goal-a"));
    act(() => result.current.goals.optimizeBuildGoalsRoute());
    const valid = successResult("valid", 2);
    valid.routeCandidates!.push({ ...valid.routeCandidates![0], totalEdgeKeys: [] });
    await act(async () => runner.complete(valid));
    expect(result.current.goals.buildGoalStatus.kind).toBe("error");
    expect(result.current.allocationPlan.previewNodePath).toEqual([]);
  });

  it("rechecks the current tree before accepting late progress and before applying", () => {
    const runner = controlledRunner();
    const { result } = renderHook(() => {
      const [visibleGraph, setGraph] = useState(fixtureGraph());
      const [allocationPlan, setAllocationPlan] = useState(fixtureAllocationPlan());
      return { allocationPlan, setGraph, goals: useBuildGoalsState({ visibleGraph, allocationPlan, setAllocationPlan, runOptimization: runner.run }) };
    });
    act(() => result.current.goals.addBuildGoal("goal-a"));
    act(() => result.current.goals.optimizeBuildGoalsRoute());
    act(() => runner.progress(successResult("valid", 2)));
    expect(result.current.goals.canApplyOptimizedRoute).toBe(true);
    act(() => result.current.setGraph({ ...fixtureGraph(), gameVersion: "new-patch" }));
    act(() => result.current.goals.applyOptimizedRoute());
    expect(result.current.goals.buildGoalStatus.kind).toBe("error");
    expect(result.current.allocationPlan.committedNodePath).toEqual(["start"]);
    expect(result.current.allocationPlan.previewNodePath).toEqual([]);
    act(() => result.current.goals.optimizeBuildGoalsRoute());
    act(() => result.current.setGraph({ ...fixtureGraph(), gameVersion: "even-newer-patch" }));
    act(() => runner.progress(successResult("late", 2)));
    expect(result.current.goals.buildGoalStatus.kind).toBe("error");
    expect(result.current.allocationPlan.previewNodePath).toEqual([]);
  });
  it.each(["cap", "weapons"] as const)("rejects applying an old preview after %s constraints change", (kind) => {
    const runner = controlledRunner();
    const { result } = renderHook(() => {
      const [allocationPlan, setAllocationPlan] = useState(fixtureAllocationPlan());
      const [limit, setLimit] = useState(123);
      const [weapons, setWeapons] = useState<{ 1: string[]; 2: string[] }>({ 1: [], 2: [] });
      return { allocationPlan, setLimit, setWeapons, goals: useBuildGoalsState({ visibleGraph: fixtureGraph(), allocationPlan, setAllocationPlan,
        runOptimization: runner.run, mainPointLimit: limit, weaponSetAllocationNodeIds: weapons }) };
    });
    act(() => result.current.goals.addBuildGoal("goal-a"));
    act(() => result.current.goals.optimizeBuildGoalsRoute());
    act(() => runner.progress(successResult("valid", 2)));
    expect(result.current.goals.canApplyOptimizedRoute).toBe(true);
    act(() => kind === "cap" ? result.current.setLimit(1) : result.current.setWeapons({ 1: ["mid"], 2: [] }));
    act(() => result.current.goals.applyOptimizedRoute());
    expect(result.current.goals.buildGoalStatus.kind).toBe("error");
    expect(result.current.goals.canApplyOptimizedRoute).toBe(false);
    expect(result.current.allocationPlan.committedNodePath).toEqual(["start"]);
  });

  it("uses and preserves the pending allocation as a zero-cost base", async () => {
    const initial: AllocationPlan = { ...fixtureAllocationPlan(), previewNodePath: ["start", "mid"], previewEdgeKeys: ["mid::start"] };
    const { result } = renderHook(() => {
      const [allocationPlan, setAllocationPlan] = useState(initial);
      return { allocationPlan, goals: useBuildGoalsState({ visibleGraph: fixtureGraph(), allocationPlan, setAllocationPlan,
        runOptimization: (request) => ({ promise: Promise.resolve(optimizeBuildGoals(request)), cancel: vi.fn() }) }) };
    });
    act(() => result.current.goals.addBuildGoal("goal-a"));
    await act(async () => result.current.goals.optimizeBuildGoalsRoute());
    expect(result.current.goals.buildGoalStatus).toMatchObject({ kind: "success", pointCost: 1 });
    expect(result.current.allocationPlan.previewHighlightNodeIds).toEqual(["goal-a"]);
    act(() => result.current.goals.applyOptimizedRoute());
    expect(result.current.allocationPlan.committedNodePath).toEqual(["start", "mid", "goal-a"]);
  });
});

function controlledRunner() {
  let callbacks: BuildGoalsOptimizationCallbacks;
  let resolve: (result: BuildGoalsOptimizeResult) => void;
  return {
    run: vi.fn((_request: BuildGoalsOptimizeRequest, next: BuildGoalsOptimizationCallbacks = {}): BuildGoalsOptimizationRun => {
      callbacks = next;
      return { promise: new Promise((done) => { resolve = done; }), cancel: vi.fn() };
    }),
    progress: (result: BuildGoalsOptimizeResult) => callbacks.onProgress?.(result),
    complete: (result: BuildGoalsOptimizeResult) => resolve(result),
  };
}

function fixtureAllocationPlan(): AllocationPlan {
  return {
    committedNodePath: ["start"],
    committedEdgeKeys: [],
    previewNodePath: [],
    previewEdgeKeys: [],
    previewRouteNodePath: [],
  };
}

function fixtureGraph(): TreeGraph {
  return {
    schemaVersion: 1,
    gameVersion: "build-goals-fixture",
    extractedAt: "2026-06-01T00:00:00.000Z",
    source: { kind: "fixture", path: "src/app/useBuildGoalsState.test.ts" },
    nodes: {
      start: fixtureNode("start", "Start"),
      mid: fixtureNode("mid", "Mid", ["+5 to Intelligence"]),
      alt: fixtureNode("alt", "Alt", ["+5 to Strength"]),
      "alt-mid": fixtureNode("alt-mid", "Alt Mid"),
      "alt-end": fixtureNode("alt-end", "Alt End"),
      "same-cost": fixtureNode("same-cost", "Same Cost", ["+5 to Dexterity"]),
      "goal-a": fixtureNode("goal-a", "Goal A", ["10% increased Damage"]),
      "goal-b": fixtureNode("goal-b", "Goal B", ["5% increased Cast Speed"]),
      "goal-c": fixtureNode("goal-c", "Goal C"),
    },
    groups: {},
    edges: [
      { from: "start", to: "mid" },
      { from: "mid", to: "goal-a" },
      { from: "goal-a", to: "goal-b" },
      { from: "start", to: "alt" },
      { from: "alt", to: "alt-mid" },
      { from: "alt-mid", to: "alt-end" },
      { from: "alt-end", to: "goal-b" },
      { from: "goal-b", to: "goal-a" },
      { from: "start", to: "same-cost" },
      { from: "same-cost", to: "goal-a" },
    ],
    classStarts: { WITCH: "start" },
    bounds: { minX: 0, maxX: 400, minY: 0, maxY: 100 },
  };
}

function fixtureNode(id: string, name: string, stats: string[] = []) {
  return {
    id,
    name,
    stats,
    position: { x: 0, y: 0 },
    flags: id === "start" ? { classStart: true } : { small: true },
  };
}

function successResult(
  label: string,
  pointCost: number,
  routeCandidates = [routeCandidate(label, pointCost, ["start", "mid", "goal-a"])],
): BuildGoalsOptimizeResult {
  const route = routeCandidates[0];
  return {
    status: "success",
    addedNodeIds: route.addedNodeIds,
    addedEdgeKeys: route.addedEdgeKeys,
    totalNodeIds: route.totalNodeIds,
    totalEdgeKeys: route.totalEdgeKeys,
    orderedNodeIds: route.orderedNodeIds,
    pointCost,
    unreachableGoalNodeIds: [],
    routeCandidates,
    improvementHistory: [pointCost],
    searchType: "anytime",
    completeReason: "no-improvement",
    treeFingerprint: optimizerTreeFingerprint(fixtureGraph()),
  };
}

function routeCandidate(label: string, pointCost: number, nodeIds: string[]) {
  const edgeKeys = nodeIds.slice(1).map((nodeId, index) => edgeKey(nodeIds[index], nodeId));
  return {
    label,
    addedNodeIds: nodeIds.slice(1),
    addedEdgeKeys: edgeKeys,
    totalNodeIds: nodeIds,
    totalEdgeKeys: edgeKeys,
    orderedNodeIds: nodeIds,
    pointCost,
  };
}

function edgeKey(left: string, right: string): string {
  return [left, right].sort().join("::");
}
