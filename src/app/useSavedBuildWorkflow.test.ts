import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { ClassStartOption } from "../tree/classStartAliases";
import type { OptimizedRouteChoice } from "../tree/optimizedRouteChoice";
import {
  defaultPassiveOptimizationSettings,
  normalizePassiveOptimizationSettings,
  passivePreferenceCatalog,
  type PassiveOptimizationSettings,
} from "../tree/passivePreferences";
import type { SavedBuild, SavedBuildState } from "../tree/savedBuilds";
import type { TreeGraph } from "../tree/types";
import { emptyAllocationPlanForStart, type AllocationPlan } from "./allocationPlan";
import { useSavedBuildWorkflow } from "./useSavedBuildWorkflow";
import { emptyWeaponSetAllocations, type AllocationMode, type WeaponSetAllocationNodeIds } from "./weaponSetAllocation";

describe("useSavedBuildWorkflow", () => {
  it.each<{ optimizerSettings?: PassiveOptimizationSettings }>([
    {},
    {
      optimizerSettings: {
        mode: "weighted",
        extraPointBudget: 3,
        preferences: [{ id: passivePreferenceCatalog[0].id, weight: 2 }],
      },
    },
    {
      optimizerSettings: {
        mode: "weighted",
        extraPointBudget: Number.POSITIVE_INFINITY,
        preferences: [{ id: passivePreferenceCatalog[0].id, weight: Number.NaN }],
      },
    },
  ])("loads a saved build and restores normalized optimizer settings: %j", ({ optimizerSettings }) => {
    const graph = fixtureGraph();
    graph.nodes.assignment = { id: "assignment", stats: ["+5 to any Attribute"], flags: { attribute: true }, position: { x: 0, y: 0 } };
    const options = classStartOptions();
    const savedBuild: SavedBuild = {
      id: "saved-1",
      name: "Stored build",
      createdAt: "2026-06-01T00:00:00.000Z",
      updatedAt: "2026-06-02T00:00:00.000Z",
      state: savedBuildState(),
    };
    savedBuild.state.weaponSetAttachmentNodeIds = ["protected-attachment"];
    savedBuild.state.travelAttributes = { defaultAttribute: "strength", nodeOverrides: { assignment: "dexterity", missing: "intelligence", "103": "strength" } };
    savedBuild.state.attributeTargets = { strength: 100, dexterity: -1, intelligence: 50 };
    savedBuild.state.attributeBaseline = optimizerSettings ? { strength: 50, dexterity: -1 } : undefined;
    savedBuild.state.allocationScore = { score: 10.62, pointCost: 2, contextKey: "saved-context",
      scoreVersion: { treeVersion: graph.gameVersion, treeFingerprint: "saved-fingerprint", scoringVersion: 1 } };
    if (optimizerSettings) savedBuild.state.optimizerSettings = optimizerSettings;
    const selectSavedBuild = vi.fn(() => savedBuild);
    const restoreOptimizerSettings = vi.fn();
    const clearOptimizedRouteState = vi.fn();
    const clearPobImport = vi.fn();
    const clearTreeInteractionState = vi.fn();
    const setWeaponSetAttachmentNodeIds = vi.fn();
    const setTravelAttributes = vi.fn();
    const setAttributeTargets = vi.fn();
    const setAttributeBaseline = vi.fn();
    const setAllocationScore = vi.fn();

    const { result } = renderHook(() => {
      const [selectedClassStartId, setSelectedClassStartId] = useState<string | undefined>("witch");
      const [pathStartNodeId, setPathStartNodeId] = useState<string | undefined>("100");
      const [allocationPlan, setAllocationPlan] = useState<AllocationPlan>(emptyAllocationPlanForStart("100"));
      const [nodeVisualScale, setNodeVisualScale] = useState(1);
      const [activeAllocationMode, setActiveAllocationMode] = useState<AllocationMode>("main");
      const [weaponSetAllocationNodeIds, setWeaponSetAllocationNodeIds] = useState<WeaponSetAllocationNodeIds>(
        () => emptyWeaponSetAllocations(),
      );
      const [buildGoalNodeIds, setBuildGoalNodeIds] = useState(["old-goal"]);
      const [ascendancyNodeIds, setAscendancyAllocationNodeIds] = useState(["old-ascendancy"]);
      const [appliedOptimizedRouteChoice, setAppliedOptimizedRouteChoice] = useState<OptimizedRouteChoice | undefined>({
        routeIndex: 0,
        routeNumber: 1,
        routeCount: 1,
        pointCost: 1,
        pointDeltaFromBest: 0,
        pointCostRouteNumber: 1,
        pointCostRouteCount: 1,
      });
      const [searchQuery, setSearchQuery] = useState("minion");
      const [searchFocusedNodeId, setSearchFocusedNodeId] = useState<string | undefined>("101");
      const workflow = useSavedBuildWorkflow({
        graph,
        classStartOptions: options,
        pathStartNodeId,
        setSelectedClassStartId,
        setPathStartNodeId,
        setAllocationPlan,
        resetAllocationPlan: () => undefined,
        nodeVisualScaleOptions: [1, 2, 3],
        defaultNodeVisualScale: 3,
        setNodeVisualScale,
        setActiveAllocationMode,
        setWeaponSetAllocationNodeIds,
        setWeaponSetAttachmentNodeIds,
        setBuildGoalNodeIds,
        setAscendancyAllocationNodeIds,
        setAppliedOptimizedRouteChoice,
        restoreOptimizerSettings,
        setTravelAttributes,
        setAttributeTargets,
        setAttributeBaseline,
        setAllocationScore,
        resetAscendancyAllocation: () => undefined,
        clearOptimizedRouteState,
        clearPobImport,
        selectSavedBuild,
        markNewUnsavedBuild: () => undefined,
        deleteSelectedSavedBuild: () => undefined,
        setSearchQuery,
        setSearchFocusedNodeId,
        clearTreeInteractionState,
      });

      return {
        ...workflow,
        selectedClassStartId,
        pathStartNodeId,
        allocationPlan,
        nodeVisualScale,
        activeAllocationMode,
        weaponSetAllocationNodeIds,
        buildGoalNodeIds,
        ascendancyNodeIds,
        appliedOptimizedRouteChoice,
        searchQuery,
        searchFocusedNodeId,
      };
    });

    act(() => {
      result.current.loadSavedBuild("saved-1");
    });

    expect(selectSavedBuild).toHaveBeenCalledWith("saved-1");
    expect(setWeaponSetAttachmentNodeIds).toHaveBeenCalledWith(["protected-attachment"]);
    expect(setTravelAttributes).toHaveBeenCalledWith({ defaultAttribute: "strength", nodeOverrides: { assignment: "dexterity" } });
    expect(setAttributeTargets).toHaveBeenCalledWith({ strength: 100, intelligence: 50 });
    expect(setAttributeBaseline).toHaveBeenCalledWith(optimizerSettings ? { strength: 50 } : undefined);
    expect(setAllocationScore).toHaveBeenCalledExactlyOnceWith(savedBuild.state.allocationScore);
    expect(setAllocationScore.mock.calls[0][0]).not.toBe(savedBuild.state.allocationScore);
    expect(restoreOptimizerSettings).toHaveBeenCalledExactlyOnceWith(
      normalizePassiveOptimizationSettings(optimizerSettings),
    );
    if (optimizerSettings) {
      expect(restoreOptimizerSettings.mock.calls[0][0]).not.toBe(optimizerSettings);
    }
    expect(clearOptimizedRouteState).toHaveBeenCalledTimes(1);
    expect(clearPobImport).toHaveBeenCalledTimes(1);
    expect(clearTreeInteractionState).toHaveBeenCalledTimes(1);
    expect(result.current.searchQuery).toBe("");
    expect(result.current.searchFocusedNodeId).toBeUndefined();
    expect(result.current.selectedClassStartId).toBe("ranger:amazon");
    expect(result.current.pathStartNodeId).toBe("200");
    expect(result.current.nodeVisualScale).toBe(3);
    expect(result.current.activeAllocationMode).toBe("weapon2");
    expect(result.current.weaponSetAllocationNodeIds).toEqual({ 1: ["201"], 2: ["202"] });
    expect(result.current.buildGoalNodeIds).toEqual(["103"]);
    expect(result.current.ascendancyNodeIds).toEqual(["301", "302"]);
    expect(result.current.appliedOptimizedRouteChoice).toBeUndefined();
    expect(result.current.savedRouteRestoration?.choice).toEqual({
      routeIndex: 2,
      routeNumber: 3,
      routeCount: 4,
      pointCost: 42,
      pointDeltaFromBest: 1,
      pointCostRouteNumber: 1,
      pointCostRouteCount: 2,
    });
    expect(result.current.savedRouteRestoration?.pathStartNodeId).toBe("200");
    expect(result.current.savedRouteRestoration?.buildId).toBe("saved-1");
    expect(result.current.savedRouteRestoration?.allocationScore).toEqual(savedBuild.state.allocationScore);
    expect(result.current.savedRouteRestoration?.allocationPlan).toEqual(savedBuild.state.allocationPlan);
    expect(result.current.savedRouteRestoration?.allocationPlan.committedNodePath).not.toBe(savedBuild.state.allocationPlan.committedNodePath);
    expect(result.current.savedRouteRestoration?.choice).not.toBe(savedBuild.state.optimizedRouteChoice);
    expect(result.current.allocationPlan).toMatchObject({
      committedNodePath: ["200", "201"],
      committedEdgeKeys: ["200::201"],
      previewNodePath: ["201", "202"],
      previewEdgeKeys: ["201::202"],
      previewRouteNodePath: ["202"],
      noAllocationPathNodeId: undefined,
    });

    const firstRestoration = result.current.savedRouteRestoration;
    act(() => result.current.loadSavedBuild("saved-1"));
    expect(result.current.savedRouteRestoration).not.toBe(firstRestoration);
    act(() => result.current.newUnsavedBuild());
    expect(result.current.savedRouteRestoration).toBeUndefined();
    expect(setAllocationScore).toHaveBeenLastCalledWith(undefined);
    act(() => {
      result.current.loadSavedBuild("saved-1");
      result.current.clearWorkingBuildState();
    });
    expect(result.current.savedRouteRestoration).toBeUndefined();
  });

  it("clears working state for new and deleted builds", () => {
    const graph = fixtureGraph();
    const resetAllocationPlan = vi.fn();
    const resetAscendancyAllocation = vi.fn();
    const clearOptimizedRouteState = vi.fn();
    const clearPobImport = vi.fn();
    const clearTreeInteractionState = vi.fn();
    const markNewUnsavedBuild = vi.fn();
    const restoreOptimizerSettings = vi.fn();
    const deleteSelectedSavedBuild = vi.fn(() => ({
      id: "saved-1",
      name: "Stored build",
      createdAt: "2026-06-01T00:00:00.000Z",
      updatedAt: "2026-06-02T00:00:00.000Z",
      state: savedBuildState(),
    } satisfies SavedBuild));

    const { result } = renderHook(() => {
      const [buildGoalNodeIds, setBuildGoalNodeIds] = useState(["old-goal"]);
      const [activeAllocationMode, setActiveAllocationMode] = useState<AllocationMode>("weapon1");
      const [weaponSetAllocationNodeIds, setWeaponSetAllocationNodeIds] = useState<WeaponSetAllocationNodeIds>({
        1: ["201"],
        2: ["202"],
      });
      const [appliedOptimizedRouteChoice, setAppliedOptimizedRouteChoice] = useState<OptimizedRouteChoice | undefined>({
        routeIndex: 1,
        routeNumber: 2,
        routeCount: 2,
        pointCost: 10,
        pointDeltaFromBest: 1,
        pointCostRouteNumber: 1,
        pointCostRouteCount: 1,
      });
      const [searchQuery, setSearchQuery] = useState("damage");
      const [searchFocusedNodeId, setSearchFocusedNodeId] = useState<string | undefined>("103");
      const workflow = useSavedBuildWorkflow({
        graph,
        classStartOptions: classStartOptions(),
        pathStartNodeId: "200",
        setSelectedClassStartId: () => undefined,
        setPathStartNodeId: () => undefined,
        setAllocationPlan: () => undefined,
        resetAllocationPlan,
        nodeVisualScaleOptions: [1, 2, 3],
        defaultNodeVisualScale: 3,
        setNodeVisualScale: () => undefined,
        setActiveAllocationMode,
        setWeaponSetAllocationNodeIds,
        setBuildGoalNodeIds,
        setAscendancyAllocationNodeIds: () => undefined,
        setAppliedOptimizedRouteChoice,
        restoreOptimizerSettings,
        resetAscendancyAllocation,
        clearOptimizedRouteState,
        clearPobImport,
        selectSavedBuild: () => undefined,
        markNewUnsavedBuild,
        deleteSelectedSavedBuild,
        setSearchQuery,
        setSearchFocusedNodeId,
        clearTreeInteractionState,
      });

      return {
        ...workflow,
        buildGoalNodeIds,
        activeAllocationMode,
        weaponSetAllocationNodeIds,
        appliedOptimizedRouteChoice,
        searchQuery,
        searchFocusedNodeId,
      };
    });

    act(() => {
      result.current.newUnsavedBuild();
    });

    expect(result.current.buildGoalNodeIds).toEqual([]);
    expect(result.current.activeAllocationMode).toBe("main");
    expect(result.current.weaponSetAllocationNodeIds).toEqual({ 1: [], 2: [] });
    expect(result.current.appliedOptimizedRouteChoice).toBeUndefined();
    expect(result.current.searchQuery).toBe("");
    expect(result.current.searchFocusedNodeId).toBeUndefined();
    expect(resetAllocationPlan).toHaveBeenLastCalledWith("200");
    expect(resetAscendancyAllocation).toHaveBeenCalledTimes(1);
    expect(markNewUnsavedBuild).toHaveBeenCalledWith("New unsaved build");
    expect(restoreOptimizerSettings).toHaveBeenCalledExactlyOnceWith(defaultPassiveOptimizationSettings());

    act(() => {
      result.current.deleteSelectedBuild();
    });

    expect(deleteSelectedSavedBuild).toHaveBeenCalledTimes(1);
    expect(resetAllocationPlan).toHaveBeenLastCalledWith("200");
    expect(resetAscendancyAllocation).toHaveBeenCalledTimes(2);
    expect(result.current.appliedOptimizedRouteChoice).toBeUndefined();
    expect(clearOptimizedRouteState).toHaveBeenCalledTimes(2);
    expect(clearPobImport).toHaveBeenCalledTimes(2);
    expect(clearTreeInteractionState).toHaveBeenCalledTimes(2);
    expect(restoreOptimizerSettings).toHaveBeenCalledTimes(2);
    expect(restoreOptimizerSettings).toHaveBeenLastCalledWith(defaultPassiveOptimizationSettings());
    expect(restoreOptimizerSettings.mock.calls[1][0]).not.toBe(restoreOptimizerSettings.mock.calls[0][0]);
  });
});

function savedBuildState(): SavedBuildState {
  return {
    selectedClassStartId: "ranger:amazon",
    pathStartNodeId: "200",
    allocationPlan: {
      committedNodePath: ["200", "201", "missing"],
      committedEdgeKeys: ["200::201", "201::missing"],
      previewNodePath: ["201", "202", "missing"],
      previewEdgeKeys: ["201::202", "202::missing"],
      previewRouteNodePath: ["202", "missing"],
      noAllocationPathNodeId: "missing",
    },
    nodeVisualScale: 9,
    buildGoalNodeIds: ["103", "200", "missing"],
    ascendancyAllocationNodeIds: ["301", "missing", "302"],
    activeAllocationMode: "weapon2",
    weaponSetAllocationNodeIds: { 1: ["201"], 2: ["202", "missing"] },
    optimizedRouteChoice: {
      routeIndex: 2,
      routeNumber: 3,
      routeCount: 4,
      pointCost: 42,
      pointDeltaFromBest: 1,
      pointCostRouteNumber: 1,
      pointCostRouteCount: 2,
    },
  };
}

function classStartOptions(): ClassStartOption[] {
  return [
    {
      id: "witch",
      label: "Witch",
      className: "Witch",
      rootClassId: "WITCH",
      nodeId: "100",
    },
    {
      id: "ranger:amazon",
      label: "Ranger - Amazon",
      className: "Ranger",
      rootClassId: "RANGER",
      nodeId: "200",
      ascendancy: {
        id: "amazon",
        name: "Amazon",
        startNodeId: "300",
      },
    },
  ];
}

function fixtureGraph(): TreeGraph {
  return {
    schemaVersion: 1,
    gameVersion: "saved-build-workflow-fixture",
    extractedAt: "2026-06-03T00:00:00.000Z",
    source: { kind: "fixture", path: "src/app/useSavedBuildWorkflow.test.ts" },
    nodes: {
      "100": {
        id: "100",
        name: "Witch Start",
        stats: [],
        position: { x: 0, y: 0 },
        flags: { classStart: true },
      },
      "200": {
        id: "200",
        name: "Ranger Start",
        stats: [],
        position: { x: 0, y: 0 },
        flags: { classStart: true },
      },
      "201": {
        id: "201",
        name: "Saved Path",
        stats: ["5% increased Damage"],
        position: { x: 100, y: 0 },
        flags: { small: true },
      },
      "202": {
        id: "202",
        name: "Saved Preview",
        stats: ["5% increased Speed"],
        position: { x: 200, y: 0 },
        flags: { small: true },
      },
      "103": {
        id: "103",
        name: "Saved Goal",
        stats: ["20% increased Damage"],
        position: { x: 300, y: 0 },
        flags: { notable: true },
      },
      "300": {
        id: "300",
        name: "Amazon Start",
        stats: [],
        position: { x: 10_000, y: 0 },
        flags: { ascendancy: true, classStart: true },
        ascendancy: {
          id: "amazon",
          name: "Amazon",
          className: "Ranger",
          disabled: false,
          startNode: true,
        },
      },
      "301": {
        id: "301",
        name: "Amazon First",
        stats: ["20% increased Ascendancy Power"],
        position: { x: 10_100, y: 0 },
        flags: { ascendancy: true, notable: true },
        ascendancy: {
          id: "amazon",
          name: "Amazon",
          className: "Ranger",
          disabled: false,
        },
      },
      "302": {
        id: "302",
        name: "Amazon Second",
        stats: ["20% increased Ascendancy Speed"],
        position: { x: 10_200, y: 0 },
        flags: { ascendancy: true, notable: true },
        ascendancy: {
          id: "amazon",
          name: "Amazon",
          className: "Ranger",
          disabled: false,
        },
      },
    },
    groups: {},
    edges: [
      { from: "200", to: "201" },
      { from: "201", to: "202" },
      { from: "300", to: "301" },
      { from: "301", to: "302" },
    ],
    classStarts: {
      WITCH: "100",
      RANGER: "200",
    },
    bounds: { minX: 0, maxX: 300, minY: 0, maxY: 0 },
  };
}
