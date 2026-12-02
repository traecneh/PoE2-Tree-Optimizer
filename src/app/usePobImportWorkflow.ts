import { useCallback, type Dispatch, type SetStateAction } from "react";
import { resolveClassStartOptionFromPobMetadata, type ClassStartOption } from "../tree/classStartAliases";
import { importBuildGoalsFromPobCode } from "../tree/pobBuildImport";
import type { TreeGraph } from "../tree/types";
import { normalizeTravelAttributes, type TravelAttributeSettings } from "../tree/travelAttributes";
import type { PobBuildImportStatus } from "../viewer/BuildGoalsPanel";
import { mergeNodeIds } from "./allocationPlan";
import { deriveWeaponAttachments } from "../tree/allocationConstraints";
import { sanitizeAscendancyAllocationNodeIds } from "./ascendancyAllocation";
import { buildPobImportReportDetails, pobPathStartStatus } from "./pobImportStatus";
import {
  sanitizeWeaponSetAllocations,
  type WeaponSetAllocationNodeIds,
} from "./weaponSetAllocation";

type UsePobImportWorkflowOptions = {
  graph: TreeGraph;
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
  const importPobBuildGoals = useCallback(() => {
    if (pobImportCode.trim().length === 0) return;

    try {
      const result = importBuildGoalsFromPobCode(pobImportCode, graph);
      const currentGoalNodeIds = new Set(buildGoalNodeIds);
      const importedGoalNodeIds = result.goalNodeIds.filter((nodeId) => !currentGoalNodeIds.has(nodeId));
      const pathStartResolution = resolveClassStartOptionFromPobMetadata(classStartOptions, {
        className: result.className,
        ascendClassName: result.ascendClassName,
        allocatedNodeIds: result.allocatedNodeIds,
      });
      const nextClassStartOption = pathStartResolution.kind === "matched" ? pathStartResolution.option : selectedClassStartOption;
      const importedAscendancyNodeIds = sanitizeAscendancyAllocationNodeIds(
        result.ascendancyNodeIds,
        graph,
        nextClassStartOption?.ascendancy,
      );
      const importedWeaponSetAllocationNodeIds = sanitizeWeaponSetAllocations({
        1: result.weaponSet1NodeIds,
        2: result.weaponSet2NodeIds,
      }, graph);

      clearOptimizedRouteState();
      if (pathStartResolution.kind === "matched") {
        applyClassStartOption(pathStartResolution.option);
      }
      if (result.travelAttributes?.nodeOverrides) {
        setTravelAttributes?.((current) => normalizeTravelAttributes({
          ...current,
          nodeOverrides: { ...current?.nodeOverrides, ...result.travelAttributes?.nodeOverrides },
        }, graph));
      }
      setAscendancyAllocationNodeIds(importedAscendancyNodeIds);
      setWeaponSetAllocationNodeIds(importedWeaponSetAllocationNodeIds);
      setWeaponSetAttachmentNodeIds?.(deriveWeaponAttachments(graph, result.allocatedNodeIds, importedWeaponSetAllocationNodeIds, nextClassStartOption?.nodeId));
      setBuildGoalNodeIds((current) => mergeNodeIds(current, importedGoalNodeIds));
      setPobImportStatus({
        kind: "success",
        importedGoalCount: importedGoalNodeIds.length,
        pobBasePassivePointCount: result.pobBasePassivePointCount,
        selectedAscendancyNodeCount: importedAscendancyNodeIds.length,
        selectedWeaponSet1NodeCount: importedWeaponSetAllocationNodeIds[1].length,
        selectedWeaponSet2NodeCount: importedWeaponSetAllocationNodeIds[2].length,
        alreadySelectedGoalCount: result.goalNodeIds.length - importedGoalNodeIds.length,
        missingNodeCount: result.missingNodeIds.length,
        pathStart: pobPathStartStatus(pathStartResolution),
        details: buildPobImportReportDetails(result, {
          graph,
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
