import type { ClassStartOption } from "../tree/classStartAliases";
import type { OptimizedRouteChoice } from "../tree/optimizedRouteChoice";
import { normalizeAllocatedTreeScore, type AllocatedTreeScore } from "../tree/allocatedTreeScore";
import { normalizePassiveOptimizationSettings, type PassiveOptimizationSettings } from "../tree/passivePreferences";
import type { SavedBuildState } from "../tree/savedBuilds";
import type { TreeNode } from "../tree/types";
import { normalizeTravelAttributes, type TravelAttributeSettings } from "../tree/travelAttributes";
import { normalizeAttributeBaseline, normalizeAttributeTargets, type AttributeBaseline, type AttributeTargets } from "../tree/attributeTargets";
import { cloneAllocationPlan, type AllocationPlan } from "./allocationPlan";
import {
  cloneWeaponSetAllocations,
  emptyWeaponSetAllocations,
  type AllocationMode,
  type WeaponSetAllocationNodeIds,
} from "./weaponSetAllocation";

export type CreateSavedBuildStateOptions = {
  treeVersion?: string;
  selectedClassStartId: string | undefined;
  pathStartNodeId: string | undefined;
  allocationPlan: AllocationPlan;
  nodeVisualScale: number;
  buildGoalNodeIds: string[];
  ascendancyAllocationNodeIds: string[];
  activeAllocationMode?: AllocationMode;
  weaponSetAllocationNodeIds?: WeaponSetAllocationNodeIds;
  weaponSetAttachmentNodeIds?: string[];
  optimizedRouteChoice?: OptimizedRouteChoice;
  optimizerSettings?: PassiveOptimizationSettings;
  travelAttributes?: TravelAttributeSettings;
  attributeTargets?: AttributeTargets;
  attributeBaseline?: AttributeBaseline;
  allocationScore?: AllocatedTreeScore;
};

export function createSavedBuildState({
  treeVersion,
  selectedClassStartId,
  pathStartNodeId,
  allocationPlan,
  nodeVisualScale,
  buildGoalNodeIds,
  ascendancyAllocationNodeIds,
  activeAllocationMode = "main",
  weaponSetAllocationNodeIds = emptyWeaponSetAllocations(),
  weaponSetAttachmentNodeIds,
  optimizedRouteChoice,
  optimizerSettings,
  travelAttributes,
  attributeTargets,
  attributeBaseline,
  allocationScore,
}: CreateSavedBuildStateOptions): SavedBuildState {
  const normalizedTravelAttributes = normalizeTravelAttributes(travelAttributes);
  const normalizedAttributeTargets = normalizeAttributeTargets(attributeTargets);
  const normalizedAttributeBaseline = normalizeAttributeBaseline(attributeBaseline);
  const normalizedScore = normalizeAllocatedTreeScore(allocationScore);
  return {
    ...(treeVersion ? { treeVersion } : {}),
    selectedClassStartId,
    pathStartNodeId,
    allocationPlan: cloneAllocationPlan(allocationPlan),
    nodeVisualScale,
    buildGoalNodeIds: [...buildGoalNodeIds],
    ascendancyAllocationNodeIds: [...ascendancyAllocationNodeIds],
    activeAllocationMode,
    weaponSetAllocationNodeIds: cloneWeaponSetAllocations(weaponSetAllocationNodeIds),
    ...(weaponSetAttachmentNodeIds?.length ? { weaponSetAttachmentNodeIds: [...weaponSetAttachmentNodeIds] } : {}),
    optimizedRouteChoice,
    optimizerSettings: normalizePassiveOptimizationSettings(optimizerSettings),
    ...(normalizedTravelAttributes ? { travelAttributes: normalizedTravelAttributes } : {}),
    ...(normalizedAttributeTargets ? { attributeTargets: normalizedAttributeTargets } : {}),
    ...(normalizedAttributeBaseline ? { attributeBaseline: normalizedAttributeBaseline } : {}),
    ...(normalizedScore ? { allocationScore: normalizedScore } : {}),
  };
}

export function resolveSavedClassStartOption(
  state: SavedBuildState,
  options: ClassStartOption[],
): ClassStartOption | undefined {
  return (state.selectedClassStartId
    ? options.find((option) => option.id === state.selectedClassStartId)
    : undefined)
    ?? (state.pathStartNodeId
      ? options.find((option) => option.nodeId === state.pathStartNodeId)
      : undefined)
    ?? options[0];
}

export function validNodeVisualScale(
  scale: number,
  options: readonly number[],
  fallbackScale: number,
): number {
  return options.some((option) => option === scale) ? scale : fallbackScale;
}

export function isBuildGoalableNode(node: TreeNode): boolean {
  return canAddBuildGoal(node, {});
}

export function canAddBuildGoal(node: TreeNode, options: { allowAnyPassive?: boolean }): boolean {
  if (node.flags.classStart || node.flags.ascendancy || node.flags.mastery) return false;
  return Boolean(options.allowAnyPassive || node.flags.notable || node.flags.keystone || node.flags.jewelSocket);
}
