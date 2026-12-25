import { useEffect, useMemo, useState } from "react";
import {
  canAddBuildGoal,
  createSavedBuildState,
  isBuildGoalableNode,
} from "./app/buildWorkflow";
import { chooseAscendancyVariant } from "./app/ascendancyAllocation";
import { useAscendancyAllocationState } from "./app/useAscendancyAllocationState";
import { useAllocationDisplayViewModel } from "./app/useAllocationDisplayViewModel";
import { useSplitPlanner } from "./app/useSplitPlanner";
import { SplitPlanner } from "./viewer/SplitPlanner";
import { useRecommendedUpgrades } from "./app/useRecommendedUpgrades";
import { RecommendedUpgrades } from "./viewer/RecommendedUpgrades";
import { useAllocationPlanState } from "./app/useAllocationPlanState";
import { useBuildGoalsState } from "./app/useBuildGoalsState";
import { useBuildWorkflowActions } from "./app/useBuildWorkflowActions";
import { useGraphPathStartState } from "./app/useGraphPathStartState";
import { usePassiveGoalViewModel } from "./app/usePassiveGoalViewModel";
import { usePobImportState } from "./app/usePobImportState";
import { useSavedBuildState } from "./app/useSavedBuildState";
import { useTreeInteractionState } from "./app/useTreeInteractionState";
import { useTreeStateCleanupEffects } from "./app/useTreeStateCleanupEffects";
import {
  emptyWeaponSetAllocations,
  type AllocationMode,
  type WeaponSetAllocationNodeIds,
} from "./app/weaponSetAllocation";
import { filterVisibleTreeGraph } from "./tree/treeVisibility";
import { reachableAllocation } from "./tree/splitPersonality";
import { discardAllocationPlanPreview, mergeEdgeKeys, mergeNodeIds, reconcileAllocationStarts } from "./app/allocationPlan";
import { maxPassiveAllocationPointCount, pathSeekerBenefits } from "./tree/passivePointBudget";
import { applyTravelAttributes, isTravelAttributeNode, normalizeTravelAttributes, type TravelAttributeSettings } from "./tree/travelAttributes";
import { attributeBaselineKey, evaluateAttributeTargets, normalizeAttributeBaseline, type AttributeBaseline, type AttributeTargets } from "./tree/attributeTargets";
import { BuildSummaryPanel } from "./viewer/BuildSummaryPanel";
import { savedTrapResolution } from "./app/restoreProsperosPact";
import type { TrapChoice } from "./tree/prosperosPact";
import { TrapChoiceDialog } from "./viewer/TrapChoiceDialog";
import { AppHeader } from "./viewer/AppHeader";
import { SidePanel } from "./viewer/SidePanel";
import { TreeViewerPanel } from "./viewer/TreeViewerPanel";

const nodeVisualScaleOptions = [1, 1.5, 2, 3] as const;
const defaultNodeVisualScale = 3;

type AppProps = {
  requestedPassive?: { id: string };
  loadTree?: typeof import("./tree/loadPublicTreeGraph").loadPublicTreeGraph;
  loadingView?: React.ReactElement;
};

export default function App({ requestedPassive, loadTree, loadingView }: AppProps = {}) {
  const tree = useGraphPathStartState({ loadGraph: loadTree });
  if (tree.graphLoadStatus === "loading" && loadingView) return loadingView;
  return <Optimizer tree={tree} requestedPassive={requestedPassive} />;
}

function Optimizer({ tree, requestedPassive }: {
  tree: ReturnType<typeof useGraphPathStartState>;
  requestedPassive?: { id: string };
}) {
  const [travelAttributes, setTravelAttributes] = useState<TravelAttributeSettings | undefined>();
  const [attributeTargets, setAttributeTargets] = useState<AttributeTargets | undefined>();
  const [attributeBaseline, setAttributeBaseline] = useState<AttributeBaseline | undefined>();
  const { allocationPlan, setAllocationPlan, resetAllocationPlan } = useAllocationPlanState();
  const [activeAllocationMode, setActiveAllocationMode] = useState<AllocationMode>("main");
  const [weaponSetAllocationNodeIds, setWeaponSetAllocationNodeIds] = useState<WeaponSetAllocationNodeIds>(
    () => emptyWeaponSetAllocations(),
  );
  const [weaponSetAttachmentNodeIds, setWeaponSetAttachmentNodeIds] = useState<string[]>([]);
  const [pendingTrap, setPendingTrap] = useState<{ kind: "saved"; id: string } | { kind: "pob" }>();
  const [nodeVisualScale, setNodeVisualScale] = useState<number>(defaultNodeVisualScale);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchFocusedNodeId, setSearchFocusedNodeId] = useState<string | undefined>();
  const [searchedPassive, setSearchedPassive] = useState<{ id: string; origin?: { id: string } }>();
  const {
    pobImportCode,
    setPobImportCode,
    pobImportStatus,
    setPobImportStatus,
    clearPobImport,
    clearPobImportStatus,
  } = usePobImportState();
  const {
    baseGraph,
    graph,
    graphLoadStatus,
    classStartOptions,
    selectedClassStartId,
    setSelectedClassStartId,
    selectedClassStartOption,
    selectedAscendancy,
    pathStartNodeId,
    setPathStartNodeId,
  } = tree;
  const hasTravelAttributes = useMemo(() => Object.values(graph.nodes).some(isTravelAttributeNode), [graph]);
  const treeDataVersionLabel = graphLoadStatus === "loaded"
    ? `PoE2 ${graph.gameVersion}`
    : graphLoadStatus === "loading" ? "Loading..." : "Sample tree";
  const {
    setAscendancyAllocationNodeIds,
    activeAscendancyAllocationNodeIds,
    activeAscendancyPointCostByNodeId,
    activeAscendancyPointCount,
    activeAscendancyAllocationEdgeKeys,
    resetAscendancyAllocation,
    toggleAscendancyAllocationNode,
  } = useAscendancyAllocationState(graph, selectedAscendancy);
  const {
    savedBuilds,
    selectedSavedBuild,
    selectedSavedBuildId,
    savedBuildName,
    savedBuildStatus,
    savedBuildStatusFeedbackKey,
    showSavedBuildStatus,
    canExportSavedBuilds,
    saveCurrentBuild,
    renameSelectedBuild,
    loadSavedBuild: selectSavedBuild,
    reportSavedScoreNeedsRefresh,
    newUnsavedBuild: markNewUnsavedBuild,
    deleteSelectedBuild: deleteSelectedSavedBuild,
    exportSavedBuildsJson,
    importSavedBuildsJson,
    clearSavedBuildStatus,
  } = useSavedBuildState({ getCurrentState: currentSavedBuildState });
  const { pointBonus, additionalRootId } = pathSeekerBenefits(graph, pathStartNodeId, {
    selectedAscendancyId: selectedAscendancy?.id,
    allocatedAscendancyNodeIds: activeAscendancyAllocationNodeIds,
  });
  const passiveLimit = maxPassiveAllocationPointCount + pointBonus;
  const optimizerMainPointLimit = passiveLimit - Math.max(weaponSetAllocationNodeIds[1].length, weaponSetAllocationNodeIds[2].length);
  useEffect(() => {
    setAllocationPlan(plan => reconcileAllocationStarts(plan, graph, pathStartNodeId, additionalRootId));
  }, [graph, pathStartNodeId, additionalRootId, allocationPlan.committedNodePath, allocationPlan.splitPersonality, setAllocationPlan]);

  const jewelSockets = useMemo(() => {
    if (!pathStartNodeId) return [];
    const sockets = allocationPlan.committedNodePath.filter(id => graph.nodes[id]?.flags.jewelSocket && !graph.nodes[id].flags.ascendancy);
    if (!sockets.length) return [];
    const starts = new Set(additionalRootId ? [pathStartNodeId, additionalRootId] : [pathStartNodeId]);
    const reachable = reachableAllocation(graph, starts, new Set(allocationPlan.committedNodePath), allocationPlan.committedEdgeKeys);
    return sockets.filter(id => reachable.has(id));
  }, [graph, pathStartNodeId, additionalRootId, allocationPlan.committedNodePath, allocationPlan.committedEdgeKeys]);

  const variantChoices = useMemo(() => Object.entries(graph.ascendancyChoices ?? {})
    .filter(([, choice]) => graph.nodes[choice.parentNodeId]?.ascendancy?.id === selectedAscendancy?.id),
  [graph, selectedAscendancy?.id]);
  const variantParentId = variantChoices[0]?.[1].parentNodeId;
  const variantChoiceId = variantChoices.find(([id]) => activeAscendancyAllocationNodeIds.includes(id))?.[0] ?? "";
  const sourceVisibleGraph = useMemo(
    () => filterVisibleTreeGraph(graph, {
      selectedAscendancyId: selectedAscendancy?.id,
      allocatedAscendancyNodeIds: activeAscendancyAllocationNodeIds,
    }),
    [activeAscendancyAllocationNodeIds, graph, selectedAscendancy?.id],
  );
  const visibleGraph = useMemo(() => applyTravelAttributes(sourceVisibleGraph, travelAttributes), [sourceVisibleGraph, travelAttributes]);
  const {
    buildGoalNodeIds,
    optimizerSettings,
    updateOptimizerSettings,
    restoreOptimizerSettings,
    setBuildGoalNodeIds,
    buildGoalNodeIdSet,
    buildGoalStatus,
    optimizedRouteIndex,
    routeCandidateSummaries,
    selectedRouteDetails,
    appliedOptimizedRouteChoice,
    currentScoreVersion,
    allocationScore,
    setAllocationScore,
    canRefreshAllocationScore,
    refreshAllocationScore,
    setAppliedOptimizedRouteChoice,
    canApplyOptimizedRoute,
    canDiscardPreview,
    discardPreview,
    clearOptimizedRouteState,
    addBuildGoal: addBuildGoalNodeId,
    addBuildGoals: addBuildGoalNodeIds,
    removeBuildGoal: removeBuildGoalNodeId,
    clearBuildGoals: clearBuildGoalNodeIds,
    splitRequest,
    allocationScoreInputs,
    optimizeBuildGoalsRoute,
    cancelBuildGoalsOptimization,
    selectOptimizedRoute,
    applyOptimizedRoute,
  } = useBuildGoalsState({
    attributeBaseline,
    rootNodeId: pathStartNodeId,
    selectedAscendancyId: selectedAscendancy?.id,
    allocatedAscendancyNodeIds: activeAscendancyAllocationNodeIds,
    mainPointLimit: optimizerMainPointLimit,
    weaponSetAllocationNodeIds,
    weaponSetAttachmentNodeIds,
    visibleGraph,
    allocationPlan,
    setAllocationPlan,
  });
  const splitInput = activeAllocationMode === "main" ? splitRequest : undefined;
  const splitPlanner = useSplitPlanner(splitInput);
  const upgrades = useRecommendedUpgrades(allocationScoreInputs, optimizerMainPointLimit,
    activeAllocationMode !== "main" ? "Switch to Main to see upgrades."
      : canDiscardPreview ? "Apply or discard the pending route to see upgrades."
      : splitPlanner.run ? "Finish the Split Personality comparison to see upgrades." : undefined);
  function locatePassive(id: string) {
    upgrades.setSelection(undefined);
    inspectPassiveNode(id);
    setSearchFocusedNodeId(id);
    setSearchedPassive({ id, origin: requestedPassive });
  }
  const {
    allocatedNodePath,
    allocatedPointCount,
    mainPassivePointCount,
    weaponSet1PointCount,
    weaponSet2PointCount,
    weaponSet1EdgeKeys,
    weaponSet2EdgeKeys,
    displayAllocatedNodeIds,
    displayAllocatedEdgeKeys,
    allocationDistanceNodeIds,
    currentAllocationEdgeKeys,
    buildSummaryData,
  } = useAllocationDisplayViewModel({
    visibleGraph,
    allocationPlan,
    activeAscendancyAllocationNodeIds,
    activeAscendancyAllocationEdgeKeys,
    activeAscendancyPointCostByNodeId,
    activeAllocationMode,
    weaponSetAllocationNodeIds,
  });
  const attributeTargetChecks = useMemo(() => evaluateAttributeTargets(visibleGraph, allocationDistanceNodeIds, attributeTargets, {
    baseline: attributeBaseline,
    selectedAscendancyId: selectedAscendancy?.id,
    allocatedAscendancyNodeIds: activeAscendancyAllocationNodeIds,
    weaponSets: weaponSetAllocationNodeIds,
  }), [visibleGraph, allocationDistanceNodeIds, attributeTargets, attributeBaseline, selectedAscendancy?.id, activeAscendancyAllocationNodeIds, weaponSetAllocationNodeIds]);
  const weaponSet1NodeIdSet = useMemo(
    () => new Set(weaponSetAllocationNodeIds[1]),
    [weaponSetAllocationNodeIds],
  );
  const weaponSet2NodeIdSet = useMemo(
    () => new Set(weaponSetAllocationNodeIds[2]),
    [weaponSetAllocationNodeIds],
  );
  const weaponSet1EdgeKeySet = useMemo(
    () => new Set(weaponSet1EdgeKeys),
    [weaponSet1EdgeKeys],
  );
  const weaponSet2EdgeKeySet = useMemo(
    () => new Set(weaponSet2EdgeKeys),
    [weaponSet2EdgeKeys],
  );
  const {
    selectedNodeId,
    selectedNode,
    inspectionOnly,
    travelInspectionRequest,
    inspectTravelNode,
    currentPathEndpointNodeId,
    hoverPathPreviewEnabled,
    allocationPath,
    allocationPathNodeNames,
    allocationPathNodeIds,
    allocationPathEdgeKeys,
    hoverAllocationPathNodeIds,
    hoverAllocationPathEdgeKeys,
    noAllocationPathNodeId,
    treeInteractionNotice,
    clearTreeInteractionState,
    updateHoverPreviewTarget,
    toggleHoverPathPreview,
    selectTreeNode,
    inspectPassiveNode,
    allocatePreviewPath,
  } = useTreeInteractionState({
    visibleGraph,
    allocationPlan,
    setAllocationPlan,
    pathStartNodeId,
    allocationDistanceNodeIds,
    currentAllocationEdgeKeys,
    activeAllocationMode,
    weaponSetAllocationNodeIds,
    setWeaponSetAllocationNodeIds,
    clearOptimizedRouteState,
    ascendancyAllocationNodeIds: activeAscendancyAllocationNodeIds,
    toggleAscendancyAllocationNode,
  });
  const atlasPassive = graphLoadStatus === "loaded" && requestedPassive && Object.hasOwn(visibleGraph.nodes, requestedPassive.id)
    ? requestedPassive : undefined;
  const passiveToLocate = searchedPassive && searchedPassive.origin === requestedPassive && visibleGraph.nodes[searchedPassive.id]
    ? searchedPassive : atlasPassive;
  useEffect(() => {
    if (atlasPassive) inspectPassiveNode(atlasPassive.id);
  }, [inspectPassiveNode, atlasPassive]);

  const {
    buildGoalPanelGoals,
    searchResultsWithAllocationDistance,
    searchMatchNodeIds,
  } = usePassiveGoalViewModel({
    visibleGraph,
    searchQuery,
    buildGoalNodeIds,
    allocationDistanceNodeIds,
    displayAllocatedNodeIds,
  });
  const {
    savedRouteRestoration,
    canResetAllocation,
    resetAllocation,
    updateSearchQuery,
    changeSelectedClassStart,
    loadSavedBuild,
    newUnsavedBuild,
    deleteSelectedBuild,
    addBuildGoal,
    addMatchingBuildGoals,
    toggleMapBuildGoal,
    removeBuildGoal,
    clearBuildGoals,
    importPobBuildGoals,
  } = useBuildWorkflowActions({
    pobImportGraph: baseGraph,
    graph,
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
    setTravelAttributes,
    setAttributeTargets,
    setAttributeBaseline,
    setAllocationScore,
  });

  function openSavedBuild(id: string, choice?: TrapChoice) {
    const saved = savedBuilds.find(build => build.id === id);
    const trap = choice ?? (saved && savedTrapResolution(saved, baseGraph));
    if (trap === "ask") {
      setPendingTrap({ kind: "saved", id });
      return;
    }
    loadSavedBuild(id, trap);
    if (trap === "pact") showSavedBuildStatus("Prospero’s Pact moved. Optimize to reach its new location.");
  }

  function currentSavedBuildState() {
    return createSavedBuildState({
      treeVersion: baseGraph.gameVersion,
      selectedClassStartId,
      pathStartNodeId,
      allocationPlan,
      nodeVisualScale,
      buildGoalNodeIds,
      optimizerSettings,
      travelAttributes,
      attributeTargets,
      attributeBaseline,
      ascendancyAllocationNodeIds: activeAscendancyAllocationNodeIds,
      activeAllocationMode,
      weaponSetAllocationNodeIds,
      weaponSetAttachmentNodeIds,
      optimizedRouteChoice: appliedOptimizedRouteChoice,
      allocationScore,
    });
  }

  function updateTravelAttributes(next: TravelAttributeSettings | undefined) {
    // Reuse the existing cancellation/preview rollback before changing build context.
    updateOptimizerSettings(optimizerSettings);
    setTravelAttributes(normalizeTravelAttributes(next, graph));
  }

  function updateAttributeBaseline(next: AttributeBaseline | undefined) {
    const normalized = normalizeAttributeBaseline(next);
    if (attributeBaselineKey(normalized) === attributeBaselineKey(attributeBaseline)) return;
    if (optimizerSettings.mode === "weighted" && optimizerSettings.preferences.some(p => p.id === "attributes" && p.weight > 0)) {
      updateOptimizerSettings(optimizerSettings);
    }
    setAttributeBaseline(normalized);
  }

  function exportSavedBuildsFile() {
    const savedBuildsJson = exportSavedBuildsJson();
    if (!savedBuildsJson) return;
    downloadTextFile("poe2-tree-optimizer-builds.json", savedBuildsJson, "application/json");
  }

  async function importSavedBuildsFile(file: File) {
    try {
      importSavedBuildsJson(await file.text());
    } catch {
      importSavedBuildsJson("");
    }
  }

  useTreeStateCleanupEffects({
    visibleGraph: sourceVisibleGraph,
    pathStartNodeId,
    allocationPlan,
    setAllocationPlan,
    savedRouteRestoration,
    setAppliedOptimizedRouteChoice,
    currentScoreVersion,
    allocationScore,
    onSavedScoreNeedsRefresh: reportSavedScoreNeedsRefresh,
    clearOptimizedRouteState,
    setBuildGoalNodeIds,
    searchFocusedNodeId,
    setSearchFocusedNodeId,
  });

  return (
    <div className="app-shell">
      {pendingTrap && <TrapChoiceDialog onCancel={() => setPendingTrap(undefined)} onChoose={choice => {
        setPendingTrap(undefined);
        if (pendingTrap.kind === "saved") openSavedBuild(pendingTrap.id, choice);
        else importPobBuildGoals(choice);
      }} />}
      <AppHeader
        treeDataVersionLabel={treeDataVersionLabel}
        savedBuilds={savedBuilds}
        selectedSavedBuildId={selectedSavedBuildId}
        savedBuildName={savedBuildName}
        savedBuildStatus={savedBuildStatus}
        savedBuildStatusFeedbackKey={savedBuildStatusFeedbackKey}
        canDeleteSelectedBuild={Boolean(selectedSavedBuild)}
        canExportSavedBuilds={canExportSavedBuilds}
        classStartOptions={classStartOptions}
        selectedClassStartId={selectedClassStartId}
        activeAllocationMode={activeAllocationMode}
        allocatedPointCount={allocatedPointCount}
        mainPassivePointCount={mainPassivePointCount}
        weaponSet1PointCount={weaponSet1PointCount}
        weaponSet2PointCount={weaponSet2PointCount}
        activeAscendancyPointCount={activeAscendancyPointCount}
        hasSelectedAscendancy={Boolean(selectedAscendancy)}
        totalPointLimit={passiveLimit}
        jewel={jewelSockets.length ? {
          sockets: jewelSockets, value: allocationPlan.splitPersonality,
          onChange: splitPersonality => {
            clearOptimizedRouteState();
            setAllocationPlan(current => ({ ...discardAllocationPlanPreview(current), splitPersonality }));
          },
        } : undefined}
        ascendancyChoice={variantParentId ? {
          options: variantChoices,
          value: variantChoiceId,
          onChange: choiceId => {
            clearOptimizedRouteState();
            setAscendancyAllocationNodeIds(current => chooseAscendancyVariant(
              graph, selectedAscendancy, current, variantParentId, choiceId,
            ));
          },
        } : undefined}
        canResetAllocation={canResetAllocation}
        onLoadSavedBuild={openSavedBuild}
        onNewUnsavedBuild={newUnsavedBuild}
        onSaveCurrentBuild={saveCurrentBuild}
        onRenameSelectedBuild={renameSelectedBuild}
        onDeleteSelectedBuild={deleteSelectedBuild}
        onExportSavedBuilds={exportSavedBuildsFile}
        onImportSavedBuildsFile={importSavedBuildsFile}
        onChangeSelectedClassStart={changeSelectedClassStart}
        onChangeActiveAllocationMode={setActiveAllocationMode}
        onResetAllocation={resetAllocation}
      />
      {graphLoadStatus === "fallback" ? (
        <div className="data-warning" role="status">
          <strong>Real tree data is unavailable.</strong>
          <span>Using the sample fixture tree. Run npm run prepare-data before building or serving the full tool.</span>
        </div>
      ) : null}
      <main className="workspace" aria-labelledby="tool-title">
        <BuildSummaryPanel summary={buildSummaryData} />
        <TreeViewerPanel
          graph={visibleGraph}
          graphLoadStatus={graphLoadStatus}
          selectedNodeId={selectedNodeId}
          pathStartNodeId={pathStartNodeId}
          pathStartClassName={selectedClassStartOption?.className}
          activeAscendancyId={selectedAscendancy?.id}
          noAllocationPathNodeId={noAllocationPathNodeId}
          nodeVisualScale={nodeVisualScale}
          nodeVisualScaleOptions={nodeVisualScaleOptions}
          hoverPathPreviewEnabled={hoverPathPreviewEnabled}
          onNodeVisualScaleChange={setNodeVisualScale}
          onToggleHoverPathPreview={toggleHoverPathPreview}
          searchMatchNodeIds={searchMatchNodeIds}
          searchFocusedNodeId={searchFocusedNodeId}
          passiveToLocate={passiveToLocate}
          upgradeHeatmap={upgrades.heatmap}
          onReturnToUpgrade={upgrades.selected ? upgrades.returnToList : undefined}
          buildGoalNodeIds={buildGoalNodeIdSet}
          activeAllocationMode={activeAllocationMode}
          weaponSet1NodeIds={weaponSet1NodeIdSet}
          weaponSet2NodeIds={weaponSet2NodeIdSet}
          weaponSet1EdgeKeys={weaponSet1EdgeKeySet}
          weaponSet2EdgeKeys={weaponSet2EdgeKeySet}
          allocatedNodeIds={displayAllocatedNodeIds}
          allocatedEdgeKeys={displayAllocatedEdgeKeys}
          allocationPathNodeIds={upgrades.preview?.nodes ?? splitPlanner.preview?.nodes ?? allocationPathNodeIds}
          allocationPathEdgeKeys={upgrades.preview?.edges ?? splitPlanner.preview?.edges ?? allocationPathEdgeKeys}
          hoverAllocationPathNodeIds={hoverAllocationPathNodeIds}
          hoverAllocationPathEdgeKeys={hoverAllocationPathEdgeKeys}
          treeInteractionNotice={treeInteractionNotice}
          onSelectNode={selectTreeNode}
          onInspectTravelNode={inspectTravelNode}
          onAddBuildGoal={toggleMapBuildGoal}
          onHoverNode={updateHoverPreviewTarget}
        />
        <SidePanel
          attributeBaseline={attributeBaseline}
          onAttributeBaselineChange={updateAttributeBaseline}
          attributeTargets={attributeTargets}
          attributeTargetChecks={attributeTargetChecks}
          attributeTargetPreview={allocationPlan.previewNodePath.length > 0}
          onAttributeTargetsChange={setAttributeTargets}
          travelAttributes={travelAttributes}
          travelInspectionRequest={inspectionOnly ? travelInspectionRequest : undefined}
          onTravelAttributesChange={hasTravelAttributes ? updateTravelAttributes : undefined}
          mainPointLimit={optimizerMainPointLimit}
          totalPointLimit={passiveLimit}
          optimizerSettings={optimizerSettings}
          onOptimizerSettingsChange={updateOptimizerSettings}
          searchQuery={searchQuery}
          searchResults={searchResultsWithAllocationDistance}
          selectedNodeId={selectedNodeId}
          buildGoalNodeIds={buildGoalNodeIdSet}
          onSearchQueryChange={updateSearchQuery}
          onSelectNode={locatePassive}
          onHoverSearchNode={setSearchFocusedNodeId}
          canAddSearchBuildGoal={isBuildGoalableNode}
          onAddBuildGoal={addBuildGoal}
          canAddMatchingBuildGoal={(node) => canAddBuildGoal(node, { allowAnyPassive: true })}
          onAddMatchingBuildGoals={addMatchingBuildGoals}
          buildGoals={buildGoalPanelGoals}
          buildGoalStatus={buildGoalStatus}
          pobImportCode={pobImportCode}
          pobImportStatus={pobImportStatus}
          canApplyOptimizedRoute={canApplyOptimizedRoute}
          canDiscardPreview={canDiscardPreview || !!upgrades.selected}
          onDiscardPreview={() => {
            if (upgrades.selected) upgrades.setSelection(undefined);
            if (upgrades.selected || discardPreview()) clearTreeInteractionState();
          }}
          routeCandidateSummaries={routeCandidateSummaries}
          selectedRouteDetails={selectedRouteDetails}
          appliedOptimizedRouteChoice={appliedOptimizedRouteChoice}
          allocationScore={allocationScore}
          canRefreshAllocationScore={canRefreshAllocationScore}
          onRefreshAllocationScore={() => { if (refreshAllocationScore()) clearSavedBuildStatus(); }}
          selectedRouteIndex={optimizedRouteIndex}
          activeAllocationMode={activeAllocationMode}
          onPobImportCodeChange={setPobImportCode}
          onImportPobBuildGoals={() => importPobBuildGoals(undefined, () => setPendingTrap({ kind: "pob" }))}
          onRemoveGoal={removeBuildGoal}
          onClearGoals={clearBuildGoals}
          recommendedUpgrades={<RecommendedUpgrades planner={upgrades} graph={visibleGraph}
            onPreview={item => {
              upgrades.setSelection(item);
              if (item) {
                setSearchFocusedNodeId(undefined);
                inspectPassiveNode(item.id);
                setSearchedPassive({ id: item.id, origin: requestedPassive });
              } else if (selectedNodeId === upgrades.selected?.id) clearTreeInteractionState();
            }}
            onApply={() => {
              if (!upgrades.preview || !upgrades.selected) return;
              clearOptimizedRouteState();
              clearTreeInteractionState();
              clearSavedBuildStatus();
              setAllocationScore(undefined);
              setAllocationPlan({
                ...allocationPlan,
                committedNodePath: mergeNodeIds(allocationPlan.committedNodePath, upgrades.selected.path),
                committedEdgeKeys: mergeEdgeKeys(allocationPlan.committedEdgeKeys, [...upgrades.preview.edges]),
              });
            }}
          />}
          splitPlanner={splitInput && <SplitPlanner
            planner={splitPlanner}
            onLocate={locatePassive}
            onApply={route => {
              splitPlanner.cancel();
              clearOptimizedRouteState({ kind: "already-reached" });
              clearTreeInteractionState();
              setAllocationScore(undefined);
              setAllocationPlan({
                committedNodePath: route.nodeIds, committedEdgeKeys: route.edges, splitPersonality: route.jewel,
                previewNodePath: [], previewEdgeKeys: [], previewRouteNodePath: [],
              });
            }}
          />}
          onOptimize={optimizeBuildGoalsRoute}
          onCancel={cancelBuildGoalsOptimization}
          onApplyOptimizedRoute={applyOptimizedRoute}
          onSelectOptimizedRoute={selectOptimizedRoute}
          selectedNode={selectedNode}
          visibleEdges={visibleGraph.edges}
          allocationPath={inspectionOnly ? undefined : allocationPath}
          allocationPathNodeNames={allocationPathNodeNames}
          pathStartName={!inspectionOnly && currentPathEndpointNodeId ? visibleGraph.nodes[currentPathEndpointNodeId]?.name : undefined}
          canAllocatePath={!inspectionOnly && allocationPlan.previewNodePath.length > 0 && (allocationPath?.pointCost ?? 0) > 0}
          onAllocatePath={allocatePreviewPath}
          canAddSelectedBuildGoal={selectedNode ? isBuildGoalableNode(selectedNode) : false}
          isSelectedNodeBuildGoal={selectedNodeId ? buildGoalNodeIdSet.has(selectedNodeId) : false}
        />
      </main>
    </div>
  );
}

function downloadTextFile(filename: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
