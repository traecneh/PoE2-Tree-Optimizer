import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import type { ClassStartOption } from "../tree/classStartAliases";
import type { OptimizedRouteChoice } from "../tree/optimizedRouteChoice";
import { normalizeAllocatedTreeScore, type AllocatedTreeScore } from "../tree/allocatedTreeScore";
import {
  defaultPassiveOptimizationSettings,
  normalizePassiveOptimizationSettings,
  type PassiveOptimizationSettings,
} from "../tree/passivePreferences";
import { restoreProsperosPact } from "./restoreProsperosPact";
import type { TrapChoice } from "../tree/prosperosPact";
import type { SavedBuild } from "../tree/savedBuilds";
import type { TreeGraph } from "../tree/types";
import { normalizeTravelAttributes, type TravelAttributeSettings } from "../tree/travelAttributes";
import { normalizeAttributeBaseline, normalizeAttributeTargets, type AttributeBaseline, type AttributeTargets } from "../tree/attributeTargets";
import { cloneAllocationPlan, sanitizeSavedAllocationPlan, type AllocationPlan } from "./allocationPlan";
import { deriveWeaponAttachments } from "../tree/allocationConstraints";
import { sanitizeAscendancyAllocationNodeIds } from "./ascendancyAllocation";
import { resolveAscendancyChoiceIds } from "../tree/ascendancyChoices";
import {
  canAddBuildGoal,
  resolveSavedClassStartOption,
  validNodeVisualScale,
} from "./buildWorkflow";
import {
  emptyWeaponSetAllocations,
  sanitizeWeaponSetAllocations,
  type AllocationMode,
  type WeaponSetAllocationNodeIds,
} from "./weaponSetAllocation";

export type SavedRouteRestoration = {
  buildId: string;
  choice: OptimizedRouteChoice | undefined;
  allocationPlan: AllocationPlan;
  pathStartNodeId: string | undefined;
  allocationScore?: AllocatedTreeScore;
};

type UseSavedBuildWorkflowOptions = {
  graph: TreeGraph;
  classStartOptions: ClassStartOption[];
  pathStartNodeId: string | undefined;
  setSelectedClassStartId: Dispatch<SetStateAction<string | undefined>>;
  setPathStartNodeId: Dispatch<SetStateAction<string | undefined>>;
  setAllocationPlan: Dispatch<SetStateAction<AllocationPlan>>;
  resetAllocationPlan: (pathStartNodeId: string | undefined) => void;
  nodeVisualScaleOptions: readonly number[];
  defaultNodeVisualScale: number;
  setNodeVisualScale: Dispatch<SetStateAction<number>>;
  setActiveAllocationMode: Dispatch<SetStateAction<AllocationMode>>;
  setWeaponSetAllocationNodeIds: Dispatch<SetStateAction<WeaponSetAllocationNodeIds>>;
  setWeaponSetAttachmentNodeIds?: Dispatch<SetStateAction<string[]>>;
  setBuildGoalNodeIds: Dispatch<SetStateAction<string[]>>;
  setAscendancyAllocationNodeIds: Dispatch<SetStateAction<string[]>>;
  setAppliedOptimizedRouteChoice: Dispatch<SetStateAction<OptimizedRouteChoice | undefined>>;
  restoreOptimizerSettings?: (settings: PassiveOptimizationSettings) => void;
  setTravelAttributes?: Dispatch<SetStateAction<TravelAttributeSettings | undefined>>;
  setAttributeTargets?: Dispatch<SetStateAction<AttributeTargets | undefined>>;
  setAttributeBaseline?: Dispatch<SetStateAction<AttributeBaseline | undefined>>;
  setAllocationScore?: Dispatch<SetStateAction<AllocatedTreeScore | undefined>>;
  resetAscendancyAllocation: () => void;
  clearOptimizedRouteState: () => void;
  clearPobImport: () => void;
  selectSavedBuild: (buildId: string) => SavedBuild | undefined;
  markNewUnsavedBuild: (nextStatus?: string) => void;
  deleteSelectedSavedBuild: () => SavedBuild | undefined;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  setSearchFocusedNodeId: Dispatch<SetStateAction<string | undefined>>;
  clearTreeInteractionState: () => void;
};

export function useSavedBuildWorkflow({
  graph,
  classStartOptions,
  pathStartNodeId,
  setSelectedClassStartId,
  setPathStartNodeId,
  setAllocationPlan,
  resetAllocationPlan,
  nodeVisualScaleOptions,
  defaultNodeVisualScale,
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
  resetAscendancyAllocation,
  clearOptimizedRouteState,
  clearPobImport,
  selectSavedBuild,
  markNewUnsavedBuild,
  deleteSelectedSavedBuild,
  setSearchQuery,
  setSearchFocusedNodeId,
  clearTreeInteractionState,
}: UseSavedBuildWorkflowOptions) {
  const [savedRouteRestoration, setSavedRouteRestoration] = useState<SavedRouteRestoration>();

  const clearWorkingBuildState = useCallback(() => {
    setSavedRouteRestoration(undefined);
    setAllocationScore?.(undefined);
    clearOptimizedRouteState();
    clearPobImport();
    setSearchQuery("");
    setSearchFocusedNodeId(undefined);
    clearTreeInteractionState();
    setBuildGoalNodeIds([]);
    setActiveAllocationMode("main");
    setWeaponSetAllocationNodeIds(emptyWeaponSetAllocations());
    setWeaponSetAttachmentNodeIds?.([]);
    setAppliedOptimizedRouteChoice(undefined);
    restoreOptimizerSettings?.(defaultPassiveOptimizationSettings());
    setTravelAttributes?.(undefined);
    setAttributeTargets?.(undefined);
    setAttributeBaseline?.(undefined);
    resetAscendancyAllocation();
    resetAllocationPlan(pathStartNodeId);
  }, [
    clearOptimizedRouteState,
    clearPobImport,
    clearTreeInteractionState,
    pathStartNodeId,
    resetAllocationPlan,
    resetAscendancyAllocation,
    restoreOptimizerSettings,
    setTravelAttributes,
    setAttributeTargets,
    setAttributeBaseline,
    setAllocationScore,
    setAppliedOptimizedRouteChoice,
    setActiveAllocationMode,
    setBuildGoalNodeIds,
    setWeaponSetAllocationNodeIds,
    setWeaponSetAttachmentNodeIds,
    setSearchFocusedNodeId,
    setSearchQuery,
  ]);

  const loadSavedBuild = useCallback((buildId: string, choice?: TrapChoice) => {
    const saved = selectSavedBuild(buildId);
    if (!saved) return;
    const build = choice === "pact" ? restoreProsperosPact(saved, graph) : saved;

    clearOptimizedRouteState();
    clearPobImport();
    setSearchQuery("");
    setSearchFocusedNodeId(undefined);
    clearTreeInteractionState();

    const nextClassStartOption = resolveSavedClassStartOption(build.state, classStartOptions);
    const nextPathStartNodeId = nextClassStartOption?.nodeId;
    setSelectedClassStartId(nextClassStartOption?.id);
    setPathStartNodeId(nextPathStartNodeId);
    setAllocationPlan(sanitizeSavedAllocationPlan(build.state.allocationPlan, graph, nextPathStartNodeId));
    const savedAscendancyNodeIds = build.state.ascendancyAllocationNodeIds;
    const selectedAscendancy = nextClassStartOption?.ascendancy;
    const restoredChoiceIds = resolveAscendancyChoiceIds(graph, savedAscendancyNodeIds, selectedAscendancy?.id);
    setAscendancyAllocationNodeIds(sanitizeAscendancyAllocationNodeIds(
      [...savedAscendancyNodeIds, ...restoredChoiceIds],
      graph,
      selectedAscendancy,
    ));
    setNodeVisualScale(validNodeVisualScale(build.state.nodeVisualScale, nodeVisualScaleOptions, defaultNodeVisualScale));
    setActiveAllocationMode(build.state.activeAllocationMode);
    setWeaponSetAllocationNodeIds(sanitizeWeaponSetAllocations(build.state.weaponSetAllocationNodeIds, graph));
    setWeaponSetAttachmentNodeIds?.(build.state.weaponSetAttachmentNodeIds ?? deriveWeaponAttachments(graph,
      build.state.allocationPlan.previewNodePath.length ? build.state.allocationPlan.previewNodePath : build.state.allocationPlan.committedNodePath,
      sanitizeWeaponSetAllocations(build.state.weaponSetAllocationNodeIds, graph), nextPathStartNodeId));
    setBuildGoalNodeIds(build.state.buildGoalNodeIds.filter((nodeId) => {
      const node = graph.nodes[nodeId];
      return node && canAddBuildGoal(node, { allowAnyPassive: true });
    }));
    setAppliedOptimizedRouteChoice(undefined);
    // Restore after visible-tree cleanup, only if the saved allocation survived intact.
    setSavedRouteRestoration({
      buildId: build.id,
      choice: build.state.optimizedRouteChoice ? { ...build.state.optimizedRouteChoice } : undefined,
      allocationPlan: cloneAllocationPlan(build.state.allocationPlan),
      pathStartNodeId: nextPathStartNodeId,
      allocationScore: normalizeAllocatedTreeScore(build.state.allocationScore),
    });
    setAllocationScore?.(normalizeAllocatedTreeScore(build.state.allocationScore));
    restoreOptimizerSettings?.(normalizePassiveOptimizationSettings(build.state.optimizerSettings));
    setTravelAttributes?.(normalizeTravelAttributes(build.state.travelAttributes, graph));
    setAttributeTargets?.(normalizeAttributeTargets(build.state.attributeTargets));
    setAttributeBaseline?.(normalizeAttributeBaseline(build.state.attributeBaseline));
  }, [
    classStartOptions,
    clearOptimizedRouteState,
    clearPobImport,
    clearTreeInteractionState,
    defaultNodeVisualScale,
    graph,
    nodeVisualScaleOptions,
    restoreOptimizerSettings,
    setTravelAttributes,
    setAttributeTargets,
    setAttributeBaseline,
    setAllocationScore,
    selectSavedBuild,
    setAllocationPlan,
    setAscendancyAllocationNodeIds,
    setAppliedOptimizedRouteChoice,
    setActiveAllocationMode,
    setBuildGoalNodeIds,
    setNodeVisualScale,
    setPathStartNodeId,
    setSearchFocusedNodeId,
    setSearchQuery,
    setSelectedClassStartId,
    setWeaponSetAllocationNodeIds,
    setWeaponSetAttachmentNodeIds,
  ]);

  const newUnsavedBuild = useCallback((nextStatus = "New unsaved build") => {
    clearWorkingBuildState();
    markNewUnsavedBuild(nextStatus);
  }, [clearWorkingBuildState, markNewUnsavedBuild]);

  const deleteSelectedBuild = useCallback(() => {
    const deletedBuild = deleteSelectedSavedBuild();
    if (!deletedBuild) return;
    clearWorkingBuildState();
  }, [clearWorkingBuildState, deleteSelectedSavedBuild]);

  return {
    savedRouteRestoration,
    clearWorkingBuildState,
    loadSavedBuild,
    newUnsavedBuild,
    deleteSelectedBuild,
  };
}
