import type { Dispatch, SetStateAction } from "react";
import type { ClassStartOption } from "../tree/classStartAliases";
import type { OptimizedRouteChoice } from "../tree/optimizedRouteChoice";
import type { PassiveOptimizationSettings } from "../tree/passivePreferences";
import type { SavedBuild } from "../tree/savedBuilds";
import type { TreeGraph } from "../tree/types";
import type { TravelAttributeSettings } from "../tree/travelAttributes";
import type { AttributeBaseline, AttributeTargets } from "../tree/attributeTargets";
import type { PobBuildImportStatus } from "../viewer/BuildGoalsPanel";
import type { AllocationPlan } from "./allocationPlan";
import { useBuildGoalActions } from "./useBuildGoalActions";
import { useClassStartAllocationActions } from "./useClassStartAllocationActions";
import { usePobImportWorkflow } from "./usePobImportWorkflow";
import { useSavedBuildWorkflow } from "./useSavedBuildWorkflow";
import type { AllocatedTreeScore } from "../tree/allocatedTreeScore";
import { emptyWeaponSetAllocations, type AllocationMode, type WeaponSetAllocationNodeIds } from "./weaponSetAllocation";

type UseBuildWorkflowActionsOptions = {
  graph: TreeGraph;
  pobImportGraph?: TreeGraph;
  visibleGraph: TreeGraph;
  classStartOptions: ClassStartOption[];
  selectedClassStartOption: ClassStartOption | undefined;
  setSelectedClassStartId: Dispatch<SetStateAction<string | undefined>>;
  pathStartNodeId: string | undefined;
  setPathStartNodeId: Dispatch<SetStateAction<string | undefined>>;
  allocationPlan: AllocationPlan;
  setAllocationPlan: Dispatch<SetStateAction<AllocationPlan>>;
  resetAllocationPlan: (pathStartNodeId: string | undefined) => void;
  nodeVisualScaleOptions: readonly number[];
  defaultNodeVisualScale: number;
  setNodeVisualScale: Dispatch<SetStateAction<number>>;
  setActiveAllocationMode: Dispatch<SetStateAction<AllocationMode>>;
  weaponSetAllocationNodeIds: WeaponSetAllocationNodeIds;
  setWeaponSetAllocationNodeIds: Dispatch<SetStateAction<WeaponSetAllocationNodeIds>>;
  setWeaponSetAttachmentNodeIds?: Dispatch<SetStateAction<string[]>>;
  buildGoalNodeIds: string[];
  buildGoalNodeIdSet: ReadonlySet<string>;
  setBuildGoalNodeIds: Dispatch<SetStateAction<string[]>>;
  setAppliedOptimizedRouteChoice: Dispatch<SetStateAction<OptimizedRouteChoice | undefined>>;
  restoreOptimizerSettings?: (settings: PassiveOptimizationSettings) => void;
  setTravelAttributes?: Dispatch<SetStateAction<TravelAttributeSettings | undefined>>;
  setAttributeTargets?: Dispatch<SetStateAction<AttributeTargets | undefined>>;
  setAttributeBaseline?: Dispatch<SetStateAction<AttributeBaseline | undefined>>;
  setAllocationScore?: Dispatch<SetStateAction<AllocatedTreeScore | undefined>>;
  addBuildGoalNodeId: (nodeId: string) => void;
  addBuildGoalNodeIds: (nodeIds: string[]) => void;
  removeBuildGoalNodeId: (nodeId: string) => void;
  clearBuildGoalNodeIds: () => void;
  activeAscendancyAllocationNodeIds: string[];
  setAscendancyAllocationNodeIds: Dispatch<SetStateAction<string[]>>;
  resetAscendancyAllocation: () => void;
  clearOptimizedRouteState: () => void;
  pobImportCode: string;
  setPobImportStatus: Dispatch<SetStateAction<PobBuildImportStatus>>;
  clearPobImport: () => void;
  clearPobImportStatus: () => void;
  selectSavedBuild: (buildId: string) => SavedBuild | undefined;
  markNewUnsavedBuild: (nextStatus?: string) => void;
  deleteSelectedSavedBuild: () => SavedBuild | undefined;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  setSearchFocusedNodeId: Dispatch<SetStateAction<string | undefined>>;
  clearTreeInteractionState: () => void;
};

export function useBuildWorkflowActions({
  graph,
  pobImportGraph = graph,
  visibleGraph,
  classStartOptions,
  selectedClassStartOption,
  setSelectedClassStartId,
  pathStartNodeId,
  setPathStartNodeId,
  allocationPlan,
  setAllocationPlan,
  resetAllocationPlan,
  nodeVisualScaleOptions,
  defaultNodeVisualScale,
  setNodeVisualScale,
  setActiveAllocationMode,
  weaponSetAllocationNodeIds,
  setWeaponSetAllocationNodeIds,
  setWeaponSetAttachmentNodeIds,
  buildGoalNodeIds,
  buildGoalNodeIdSet,
  setBuildGoalNodeIds,
  setAppliedOptimizedRouteChoice,
  restoreOptimizerSettings,
  setTravelAttributes,
  setAttributeTargets,
  setAttributeBaseline,
  setAllocationScore,
  addBuildGoalNodeId,
  addBuildGoalNodeIds,
  removeBuildGoalNodeId,
  clearBuildGoalNodeIds,
  activeAscendancyAllocationNodeIds,
  setAscendancyAllocationNodeIds,
  resetAscendancyAllocation,
  clearOptimizedRouteState,
  pobImportCode,
  setPobImportStatus,
  clearPobImport,
  clearPobImportStatus,
  selectSavedBuild,
  markNewUnsavedBuild,
  deleteSelectedSavedBuild,
  setSearchQuery,
  setSearchFocusedNodeId,
  clearTreeInteractionState,
}: UseBuildWorkflowActionsOptions) {
  const {
    canResetAllocation,
    resetAllocation,
    applyClassStartOption,
    changeSelectedClassStart,
  } = useClassStartAllocationActions({
    allocationPlan,
    activeAscendancyAllocationNodeIds,
    classStartOptions,
    pathStartNodeId,
    setSelectedClassStartId,
    setPathStartNodeId,
    resetAllocationPlan,
    resetAscendancyAllocation,
    weaponSetAllocationNodeIds,
    resetWeaponSetAllocations: () => { setWeaponSetAllocationNodeIds(emptyWeaponSetAllocations()); setWeaponSetAttachmentNodeIds?.([]); },
    clearOptimizedRouteState,
    clearTreeInteractionState,
  });

  const {
    savedRouteRestoration,
    clearWorkingBuildState,
    loadSavedBuild,
    newUnsavedBuild,
    deleteSelectedBuild,
  } = useSavedBuildWorkflow({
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
  });

  const {
    updateSearchQuery,
    addBuildGoal,
    addMatchingBuildGoals,
    toggleMapBuildGoal,
    removeBuildGoal,
    clearBuildGoals,
  } = useBuildGoalActions({
    visibleGraph,
    buildGoalNodeIdSet,
    addBuildGoalNodeId,
    addBuildGoalNodeIds,
    removeBuildGoalNodeId,
    clearBuildGoalNodeIds,
    clearPobImportStatus,
    setSearchQuery,
    setSearchFocusedNodeId,
  });

  const { importPobBuildGoals } = usePobImportWorkflow({
    graph: pobImportGraph,
    setAllocationPlan,
    classStartOptions,
    selectedClassStartOption,
    buildGoalNodeIds,
    setBuildGoalNodeIds,
    pobImportCode,
    setAscendancyAllocationNodeIds,
    setWeaponSetAllocationNodeIds,
    setWeaponSetAttachmentNodeIds,
    setTravelAttributes,
    setPobImportStatus,
    applyClassStartOption,
    clearOptimizedRouteState,
  });

  return {
    savedRouteRestoration,
    canResetAllocation,
    resetAllocation,
    updateSearchQuery,
    changeSelectedClassStart,
    loadSavedBuild,
    clearWorkingBuildState,
    newUnsavedBuild,
    deleteSelectedBuild,
    addBuildGoal,
    addMatchingBuildGoals,
    toggleMapBuildGoal,
    removeBuildGoal,
    clearBuildGoals,
    importPobBuildGoals,
  };
}
