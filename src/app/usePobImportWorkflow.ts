import { useCallback, type Dispatch, type SetStateAction } from "react";
import { resolveClassStartOptionFromPobMetadata, type ClassStartOption } from "../tree/classStartAliases";
import { importBuildGoalsFromPobCode } from "../tree/pobBuildImport";
import { passiveOverridesFor, withPassiveOverrides } from "../tree/passiveOverrides";
import type { TrapChoice } from "../tree/prosperosPact";
import type { TreeGraph } from "../tree/types";
import { normalizeTravelAttributes, type TravelAttributeSettings } from "../tree/travelAttributes";
import type { PobBuildImportStatus } from "../viewer/BuildGoalsPanel";
import { mergeNodeIds, importedJewelAllocation, type AllocationPlan } from "./allocationPlan";
import { pathSeekerBenefits } from "../tree/passivePointBudget";
import { deriveWeaponAttachments } from "../tree/allocationConstraints";
import { sanitizeAscendancyAllocationNodeIds } from "./ascendancyAllocation";
import { buildPobImportReportDetails, pobPathStartStatus } from "./pobImportStatus";
import {
  sanitizeWeaponSetAllocations,
  type WeaponSetAllocationNodeIds,
} from "./weaponSetAllocation";

type UsePobImportWorkflowOptions = {
  graph: TreeGraph;
  setAllocationPlan?: Dispatch<SetStateAction<AllocationPlan>>;
  classStartOptions: ClassStartOption[];
  selectedClassStartOption: ClassStartOption | undefined;
  buildGoalNodeIds: string[];
  setBuildGoalNodeIds: Dispatch<SetStateAction<string[]>>;
  pobImportCode: string;
  setAscendancyAllocationNodeIds: Dispatch<SetStateAction<string[]>>;
  setWeaponSetAllocationNodeIds: Dispatch<SetStateAction<WeaponSetAllocationNodeIds>>;
  setWeaponSetAttachmentNodeIds?: Dispatch<SetStateAction<string[]>>;
  setTravelAttributes?: Dispatch<SetStateAction<TravelAttributeSettings | undefined>>;
  setPobImportStatus: Dispatch<SetStateAction<PobBuildImportStatus>>;
  applyClassStartOption: (option: ClassStartOption) => void;
  clearOptimizedRouteState: () => void;
};

export function usePobImportWorkflow({
  graph,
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
}: UsePobImportWorkflowOptions) {
  const importPobBuildGoals = useCallback((choice?: TrapChoice, ask?: () => void) => {
    if (pobImportCode.trim().length === 0) return;

    try {
      const result = importBuildGoalsFromPobCode(pobImportCode, graph, choice);
      if (result.trapNotable === "ask") {
        ask?.();
        return;
      }
      const currentGoalNodeIds = new Set(buildGoalNodeIds);
      const importedGoalNodeIds = result.goalNodeIds.filter((nodeId) => !currentGoalNodeIds.has(nodeId));
      const pathStartResolution = resolveClassStartOptionFromPobMetadata(classStartOptions, {
        className: result.className,
        ascendClassName: result.ascendClassName,
        treeVersion: result.treeVersion,
        allocatedNodeIds: result.allocatedNodeIds,
      });
      const nextClassStartOption = pathStartResolution.kind === "matched" ? pathStartResolution.option : selectedClassStartOption;
      const importGraph = withPassiveOverrides(graph, passiveOverridesFor(graph, nextClassStartOption));
      const importedAscendancyNodeIds = sanitizeAscendancyAllocationNodeIds(
        result.ascendancyNodeIds,
        importGraph,
        nextClassStartOption?.ascendancy,
      );
      const importedWeaponSetAllocationNodeIds = sanitizeWeaponSetAllocations({
        1: result.weaponSet1NodeIds,
        2: result.weaponSet2NodeIds,
      }, importGraph);

      const primary = nextClassStartOption?.nodeId;
      const { additionalRootId } = pathSeekerBenefits(importGraph, primary, {
        selectedAscendancyId: nextClassStartOption?.ascendancy?.id,
        allocatedAscendancyNodeIds: importedAscendancyNodeIds,
      });
      const extraStarts = additionalRootId ? [additionalRootId] : [];
      clearOptimizedRouteState();
      let socketPinned = false;
      if (pathStartResolution.kind === "matched") {
        applyClassStartOption(pathStartResolution.option);
        if (result.splitPersonality && setAllocationPlan) {
          const plan = importedJewelAllocation(importGraph, pathStartResolution.option.nodeId,
            additionalRootId, result.allocatedNodeIds, result.splitPersonality);
          if (plan) {
            setAllocationPlan(plan);
            socketPinned = true;
            extraStarts.push(importGraph.classStarts[result.splitPersonality.classId]);
          }
        }
      }
      if (result.travelAttributes?.nodeOverrides) {
        setTravelAttributes?.((current) => normalizeTravelAttributes({
          ...current,
          nodeOverrides: { ...current?.nodeOverrides, ...result.travelAttributes?.nodeOverrides },
        }, importGraph));
      }
      setAscendancyAllocationNodeIds(importedAscendancyNodeIds);
      setWeaponSetAllocationNodeIds(importedWeaponSetAllocationNodeIds);
      setWeaponSetAttachmentNodeIds?.(deriveWeaponAttachments(importGraph, result.allocatedNodeIds, importedWeaponSetAllocationNodeIds, primary, extraStarts));
      setBuildGoalNodeIds((current) => mergeNodeIds(current, importedGoalNodeIds));
      setPobImportStatus({
        kind: "success",
        importedGoalCount: importedGoalNodeIds.length,
        ...(result.trapNotable === "pact" ? { movedPact: true } : {}),
        ...(result.splitPersonality ? { socketPinned } : {}),
        pobBasePassivePointCount: result.pobBasePassivePointCount,
        selectedAscendancyNodeCount: importedAscendancyNodeIds.filter(id => importGraph.nodes[id]?.flags.ascendancy).length,
        selectedWeaponSet1NodeCount: importedWeaponSetAllocationNodeIds[1].length,
        selectedWeaponSet2NodeCount: importedWeaponSetAllocationNodeIds[2].length,
        alreadySelectedGoalCount: result.goalNodeIds.length - importedGoalNodeIds.length,
        missingNodeCount: result.missingNodeIds.length,
        pathStart: pobPathStartStatus(pathStartResolution),
        details: buildPobImportReportDetails(result, {
          graph: importGraph,
          importedGoalNodeIds,
          alreadySelectedGoalNodeIds: result.goalNodeIds.filter((nodeId) => currentGoalNodeIds.has(nodeId)),
          selectedAscendancyNodeIds: importedAscendancyNodeIds,
        }),
      });
    } catch (error) {
      clearOptimizedRouteState();
      setPobImportStatus({
        kind: "error",
        message: error instanceof Error ? error.message : "Could not import PoB build code.",
      });
    }
  }, [
    applyClassStartOption,
    buildGoalNodeIds,
    classStartOptions,
    clearOptimizedRouteState,
    graph,
    setAllocationPlan,
    pobImportCode,
    selectedClassStartOption,
    setAscendancyAllocationNodeIds,
    setBuildGoalNodeIds,
    setPobImportStatus,
    setWeaponSetAllocationNodeIds,
    setWeaponSetAttachmentNodeIds,
    setTravelAttributes,
  ]);

  return { importPobBuildGoals };
}
