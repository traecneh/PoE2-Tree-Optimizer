import type { AllocationPath } from "../tree/pathAllocation";
import type { OptimizedRouteChoice } from "../tree/optimizedRouteChoice";
import type { AllocatedTreeScore } from "../tree/allocatedTreeScore";
import type { TreeEdge, TreeNode } from "../tree/types";
import type { AllocationMode } from "../app/weaponSetAllocation";
import type { PassiveOptimizationSettings } from "../tree/passivePreferences";
import type { TravelAttributeSettings } from "../tree/travelAttributes";
import type { AttributeBaseline, AttributeTargetCheck, AttributeTargets } from "../tree/attributeTargets";
import {
  BuildGoalsPanel,
  type BuildGoalsPanelGoal,
  type BuildGoalsPanelStatus,
  type BuildGoalsRouteCandidateDetails,
  type BuildGoalsRouteCandidateSummary,
  type PobBuildImportStatus,
} from "./BuildGoalsPanel";
import { NodeInspector } from "./NodeInspector";
import { PassiveSearchPanel, type PassiveSearchPanelResult } from "./PassiveSearchPanel";

type SidePanelProps = {
  attributeBaseline?: AttributeBaseline;
  onAttributeBaselineChange?: (baseline: AttributeBaseline | undefined) => void;
  attributeTargets?: AttributeTargets;
  attributeTargetChecks?: AttributeTargetCheck[];
  attributeTargetPreview?: boolean;
  onAttributeTargetsChange?: (targets: AttributeTargets | undefined) => void;
  travelAttributes?: TravelAttributeSettings;
  travelInspectionRequest?: number;
  onTravelAttributesChange?: (settings: TravelAttributeSettings | undefined) => void;
  mainPointLimit?: number;
  totalPointLimit?: number;
  optimizerSettings?: PassiveOptimizationSettings;
  onOptimizerSettingsChange?: (settings: PassiveOptimizationSettings) => void;
  searchQuery: string;
  searchResults: PassiveSearchPanelResult[];
  selectedNodeId: string | undefined;
  buildGoalNodeIds: ReadonlySet<string>;
  onSearchQueryChange: (query: string) => void;
  onSelectNode: (nodeId: string) => void;
  onHoverSearchNode: (nodeId: string | undefined) => void;
  canAddSearchBuildGoal: (node: TreeNode) => boolean;
  onAddBuildGoal: (nodeId: string) => void;
  canAddMatchingBuildGoal: (node: TreeNode) => boolean;
  onAddMatchingBuildGoals: (nodeIds: string[]) => void;
  buildGoals: BuildGoalsPanelGoal[];
  buildGoalStatus: BuildGoalsPanelStatus;
  pobImportCode: string;
  pobImportStatus: PobBuildImportStatus;
  canApplyOptimizedRoute: boolean;
  canDiscardPreview?: boolean;
  onDiscardPreview?: () => void;
  routeCandidateSummaries: BuildGoalsRouteCandidateSummary[];
  selectedRouteDetails: BuildGoalsRouteCandidateDetails | undefined;
  appliedOptimizedRouteChoice?: OptimizedRouteChoice;
  allocationScore?: AllocatedTreeScore;
  canRefreshAllocationScore?: boolean;
  onRefreshAllocationScore?: () => void;
  selectedRouteIndex: number;
  activeAllocationMode: AllocationMode;
  onPobImportCodeChange: (code: string) => void;
  onImportPobBuildGoals: () => void;
  onRemoveGoal: (nodeId: string) => void;
  onClearGoals: () => void;
  splitPlanner?: React.ReactNode;
  recommendedUpgrades?: React.ReactNode;
  onOptimize: () => void;
  onCancel: () => void;
  onApplyOptimizedRoute: () => void;
  onSelectOptimizedRoute: (routeIndex: number) => void;
  selectedNode: TreeNode | undefined;
  visibleEdges: TreeEdge[];
  allocationPath: AllocationPath | undefined;
  allocationPathNodeNames: string[];
  pathStartName: string | undefined;
  canAllocatePath: boolean;
  onAllocatePath: () => void;
  canAddSelectedBuildGoal: boolean;
  isSelectedNodeBuildGoal: boolean;
};

export function SidePanel({
  attributeBaseline,
  onAttributeBaselineChange,
  attributeTargets,
  attributeTargetChecks,
  attributeTargetPreview,
  onAttributeTargetsChange,
  travelAttributes,
  travelInspectionRequest,
  onTravelAttributesChange,
  mainPointLimit,
  totalPointLimit,
  optimizerSettings,
  onOptimizerSettingsChange,
  searchQuery,
  searchResults,
  selectedNodeId,
  buildGoalNodeIds,
  onSearchQueryChange,
  onSelectNode,
  onHoverSearchNode,
  canAddSearchBuildGoal,
  onAddBuildGoal,
  canAddMatchingBuildGoal,
  onAddMatchingBuildGoals,
  buildGoals,
  buildGoalStatus,
  pobImportCode,
  pobImportStatus,
  canApplyOptimizedRoute,
  canDiscardPreview,
  onDiscardPreview,
  routeCandidateSummaries,
  selectedRouteDetails,
  appliedOptimizedRouteChoice,
  allocationScore,
  canRefreshAllocationScore,
  onRefreshAllocationScore,
  selectedRouteIndex,
  activeAllocationMode,
  onPobImportCodeChange,
  onImportPobBuildGoals,
  onRemoveGoal,
  onClearGoals,
  splitPlanner,
  recommendedUpgrades,
  onOptimize,
  onCancel,
  onApplyOptimizedRoute,
  onSelectOptimizedRoute,
  selectedNode,
  visibleEdges,
  allocationPath,
  allocationPathNodeNames,
  pathStartName,
  canAllocatePath,
  onAllocatePath,
  canAddSelectedBuildGoal,
  isSelectedNodeBuildGoal,
}: SidePanelProps) {
  return (
    <div className="side-panel" role="region" aria-label="Build controls" tabIndex={0}>
      <PassiveSearchPanel
        query={searchQuery}
        results={searchResults}
        selectedNodeId={selectedNodeId}
        buildGoalNodeIds={buildGoalNodeIds}
        onQueryChange={onSearchQueryChange}
        onSelectNode={onSelectNode}
        onHoverNode={onHoverSearchNode}
        canAddBuildGoal={canAddSearchBuildGoal}
        onAddBuildGoal={onAddBuildGoal}
        canAddMatchingBuildGoal={canAddMatchingBuildGoal}
        onAddMatchingBuildGoals={onAddMatchingBuildGoals}
      />
      <BuildGoalsPanel
        attributeBaseline={attributeBaseline}
        onAttributeBaselineChange={onAttributeBaselineChange}
        attributeTargets={attributeTargets}
        attributeTargetChecks={attributeTargetChecks}
        attributeTargetPreview={attributeTargetPreview}
        onAttributeTargetsChange={onAttributeTargetsChange}
        mainPointLimit={mainPointLimit} totalPointLimit={totalPointLimit}
        optimizerSettings={optimizerSettings}
        onOptimizerSettingsChange={onOptimizerSettingsChange}
        goals={buildGoals}
        status={buildGoalStatus}
        pobImportCode={pobImportCode}
        pobImportStatus={pobImportStatus}
        canApplyOptimizedRoute={canApplyOptimizedRoute}
        canDiscardPreview={canDiscardPreview}
        onDiscardPreview={onDiscardPreview}
        routeCandidateSummaries={routeCandidateSummaries}
        routeDetails={selectedRouteDetails}
        appliedRouteChoice={appliedOptimizedRouteChoice}
        allocationScore={allocationScore}
        canRefreshAllocationScore={canRefreshAllocationScore}
        onRefreshAllocationScore={onRefreshAllocationScore}
        selectedRouteIndex={selectedRouteIndex}
        activeAllocationMode={activeAllocationMode}
        onPobImportCodeChange={onPobImportCodeChange}
        onImportPobBuildGoals={onImportPobBuildGoals}
        onRemoveGoal={onRemoveGoal}
        onClearGoals={onClearGoals}
        splitPlanner={splitPlanner}
        recommendedUpgrades={recommendedUpgrades}
        onOptimize={onOptimize}
        onCancel={onCancel}
        onApplyOptimizedRoute={onApplyOptimizedRoute}
        onPreviousRoute={() => onSelectOptimizedRoute(selectedRouteIndex - 1)}
        onNextRoute={() => onSelectOptimizedRoute(selectedRouteIndex + 1)}
        onSelectRouteCandidate={onSelectOptimizedRoute}
      />
      <NodeInspector
        travelAttributes={travelAttributes}
        travelInspectionRequest={travelInspectionRequest}
        onTravelAttributesChange={onTravelAttributesChange}
        node={selectedNode}
        edges={visibleEdges}
        allocationPath={allocationPath}
        allocationPathNodeNames={allocationPathNodeNames}
        pathStartName={pathStartName}
        canAllocatePath={canAllocatePath}
        onAllocatePath={onAllocatePath}
        canAddBuildGoal={canAddSelectedBuildGoal}
        isBuildGoal={isSelectedNodeBuildGoal}
        onAddBuildGoal={selectedNode ? () => onAddBuildGoal(selectedNode.id) : undefined}
      />
    </div>
  );
}
