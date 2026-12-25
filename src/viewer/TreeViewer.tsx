import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FocusEvent, KeyboardEvent, MouseEvent, PointerEvent, RefObject, ReactNode } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { passiveIconPublicPath } from "../tree/passiveIconAssets";
import type { UpgradeHeatmap } from "../tree/recommendedUpgrades";
import { formatGain } from "./RecommendedUpgrades";
import { treeEdgeKey } from "../tree/pathAllocation";
import { isTravelAttributeNode } from "../tree/travelAttributes";
import type { TreeEdge, TreeGraph, TreeNode } from "../tree/types";
import type { AllocationMode } from "../app/weaponSetAllocation";
import { buildTreeEdgePath } from "./treeEdgePath";
import { buildFitViewBox, buildTreeFitBounds } from "./treeViewBox";
import { visibleIconIds } from "./treeDetail";
import { ascendancyIdFromTarget, useAscendancyInspection } from "./useAscendancyInspection";

export type DebugOverlayState = {
  showNodeIds: boolean;
  highlightMissingStats: boolean;
  highlightOrphans: boolean;
  showEdgeRoutes: boolean;
  showEdgeRouteLabels: boolean;
};

type TreeViewerProps = {
  graph: TreeGraph;
  selectedNodeId?: string;
  pathStartNodeId?: string;
  pathStartClassName?: string;
  activeAscendancyId?: string;
  noAllocationPathNodeId?: string;
  nodeVisualScale?: number;
  searchMatchNodeIds?: ReadonlySet<string>;
  searchFocusedNodeId?: string;
  passiveToLocate?: { id: string };
  upgradeHeatmap?: UpgradeHeatmap;
  buildGoalNodeIds?: ReadonlySet<string>;
  activeAllocationMode?: AllocationMode;
  weaponSet1NodeIds?: ReadonlySet<string>;
  weaponSet2NodeIds?: ReadonlySet<string>;
  weaponSet1EdgeKeys?: ReadonlySet<string>;
  weaponSet2EdgeKeys?: ReadonlySet<string>;
  allocatedNodeIds?: ReadonlySet<string>;
  allocatedEdgeKeys?: ReadonlySet<string>;
  allocationPathNodeIds?: ReadonlySet<string>;
  allocationPathEdgeKeys?: ReadonlySet<string>;
  hoverAllocationPathNodeIds?: ReadonlySet<string>;
  hoverAllocationPathEdgeKeys?: ReadonlySet<string>;
  onSelectNode: (nodeId: string) => void;
  onInspectTravelNode?: (nodeId: string) => void;
  onAddBuildGoal?: (nodeId: string) => void;
  onHoverNode?: (nodeId: string | undefined) => void;
  debug: DebugOverlayState;
  viewportSettings?: ReactNode;
};

type Point = {
  x: number;
  y: number;
};

type NodeGlyph = "class-start" | "keystone" | "notable" | "jewel-socket" | "attribute";

type NodeVisual = {
  coreRadius: number;
  frameRadius: number;
  haloRadius?: number;
  glyph?: NodeGlyph;
  accentClass: string;
  iconSize: number;
};

type RenderedTreeEdge = {
  id: string;
  key: string;
  path: string;
  routeOrbit: number | undefined;
  routeClass: string;
  ascendancyClass?: string;
  ascendancyId?: string;
  label: string | undefined;
  labelPosition: Point;
};

type RenderedTreeNode = {
  node: TreeNode;
  typeClass: string;
  visual: NodeVisual;
  label: string;
  iconPath: string | undefined;
};

type TreeLayoutProjection = {
  nodes: Record<string, TreeNode>;
  groups: TreeGraph["groups"];
};

type ViewportTransform = {
  x: number;
  y: number;
  scale: number;
};

type PendingNodePress = {
  nodeId: string;
  action: "select" | "add-build-goal";
};

const initialViewportTransform: ViewportTransform = { x: 0, y: 0, scale: 1 };
const maxVisibleEdgeLength = 3000;
const maxViewportScale = 18;
const minViewportScale = 0.2;
const viewportZoomStep = 1.5;
const defaultNodeVisualScale = 2;
const viewportMovingIdleMs = 180;
const detailThreshold = 256;
const nodeIconSizeMultiplier = 2.2;
const nodeIconClipPathId = "tree-node-icon-clip";
const nodeIconClipRadius = "0.454545";

export function TreeViewer({
  graph,
  selectedNodeId,
  pathStartNodeId,
  pathStartClassName,
  activeAscendancyId,
  noAllocationPathNodeId,
  nodeVisualScale = defaultNodeVisualScale,
  searchMatchNodeIds,
  searchFocusedNodeId,
  passiveToLocate,
  upgradeHeatmap,
  buildGoalNodeIds,
  activeAllocationMode = "main",
  weaponSet1NodeIds,
  weaponSet2NodeIds,
  weaponSet1EdgeKeys,
  weaponSet2EdgeKeys,
  allocatedNodeIds,
  allocatedEdgeKeys,
  allocationPathNodeIds,
  allocationPathEdgeKeys,
  hoverAllocationPathNodeIds,
  hoverAllocationPathEdgeKeys,
  onSelectNode,
  onInspectTravelNode,
  onAddBuildGoal,
  onHoverNode,
  debug,
  viewportSettings,
}: TreeViewerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const viewportRef = useRef<SVGGElement | null>(null);
  const viewportTransform = useRef<ViewportTransform>({ ...initialViewportTransform });
  const viewportMovingTimer = useRef<number | undefined>(undefined);
  const lastPointer = useRef<{ point: Point; startX: number; startY: number; dragged: boolean } | null>(null);
  const pendingNodePress = useRef<PendingNodePress | null>(null);
  const pendingAscendancyPress = useRef<{ id: string; nodeId?: string; touch: boolean } | null>(null);
  const suppressNextNodeClick = useRef(false);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const tooltipTitleRef = useRef<HTMLDivElement | null>(null);
  const tooltipStatsRef = useRef<HTMLDivElement | null>(null);
  const heatmapRef = useRef(upgradeHeatmap);
  useEffect(() => {
    heatmapRef.current = upgradeHeatmap;
    if (tooltipRef.current) tooltipRef.current.hidden = true;
  }, [upgradeHeatmap]);
  const onSelectNodeRef = useRef(onSelectNode);
  const onInspectTravelNodeRef = useRef(onInspectTravelNode);
  onInspectTravelNodeRef.current = onInspectTravelNode;
  const onAddBuildGoalRef = useRef(onAddBuildGoal);
  const onHoverNodeRef = useRef(onHoverNode);
  const layoutProjection = useMemo(
    () => projectActiveAscendancyLayout(graph, activeAscendancyId),
    [activeAscendancyId, graph],
  );
  const viewBox = useMemo(() => buildFitViewBox(buildTreeFitBounds(layoutProjection.nodes, activeAscendancyId, graph.bounds), 160), [layoutProjection.nodes, activeAscendancyId, graph.bounds]);
  const interactionContext = useRef({ graph, activeAscendancyId });
  interactionContext.current = { graph, activeAscendancyId };

  useEffect(() => {
    onSelectNodeRef.current = onSelectNode;
  }, [onSelectNode]);

  useEffect(() => {
    onAddBuildGoalRef.current = onAddBuildGoal;
  }, [onAddBuildGoal]);

  useEffect(() => {
    onHoverNodeRef.current = onHoverNode;
  }, [onHoverNode]);
  const connectedNodeIds = useMemo(() => new Set(graph.edges.flatMap((edge) => [edge.from, edge.to])), [graph.edges]);
  const rootClassNameByNodeId = useMemo(
    () => new Map(Object.entries(graph.classStarts).map(([classId, nodeId]) => [nodeId, classId])),
    [graph.classStarts],
  );
  const renderedEdges = useMemo(
    () => graph.edges.flatMap((edge) => {
      const originalFrom = graph.nodes[edge.from];
      const originalTo = graph.nodes[edge.to];
      if (!shouldDrawEdge(originalFrom, originalTo)) return [];

      const from = layoutProjection.nodes[edge.from];
      const to = layoutProjection.nodes[edge.to];
      if (!from || !to) return [];
      const group = from.groupId && from.groupId === to.groupId ? layoutProjection.groups[from.groupId] : undefined;
      return [{
        id: `${edge.from}-${edge.to}`,
        key: treeEdgeKey(edge.from, edge.to),
        path: buildTreeEdgePath(from, to, group, edge),
        routeOrbit: edge.connectionOrbit,
        routeClass: edgeRouteClass(edge),
        ascendancyClass: edgeAscendancyClass(originalFrom, originalTo, activeAscendancyId, pathStartClassName),
        ascendancyId: originalFrom.flags.ascendancy && originalFrom.ascendancy?.id === originalTo.ascendancy?.id ? originalFrom.ascendancy?.id : undefined,
        label: formatEdgeRouteLabel(edge.connectionOrbit),
        labelPosition: midpoint(from, to),
      }];
    }),
    [activeAscendancyId, pathStartClassName, graph.edges, graph.nodes, layoutProjection.groups, layoutProjection.nodes],
  );
  const renderedEdgeByKey = useMemo(
    () => new Map(renderedEdges.map((edge) => [edge.key, edge])),
    [renderedEdges],
  );
  const allocatedHighlightEdges = useMemo(
    () => renderedEdgesForKeys(allocatedEdgeKeys, renderedEdgeByKey),
    [allocatedEdgeKeys, renderedEdgeByKey],
  );
  const weaponSet1HighlightEdges = useMemo(
    () => renderedEdgesForKeys(weaponSet1EdgeKeys, renderedEdgeByKey),
    [renderedEdgeByKey, weaponSet1EdgeKeys],
  );
  const weaponSet2HighlightEdges = useMemo(
    () => renderedEdgesForKeys(weaponSet2EdgeKeys, renderedEdgeByKey),
    [renderedEdgeByKey, weaponSet2EdgeKeys],
  );
  const allocationPathHighlightEdges = useMemo(
    () => renderedEdgesForKeys(allocationPathEdgeKeys, renderedEdgeByKey),
    [allocationPathEdgeKeys, renderedEdgeByKey],
  );
  const hoverAllocationPathHighlightEdges = useMemo(
    () => renderedEdgesForKeys(hoverAllocationPathEdgeKeys, renderedEdgeByKey),
    [hoverAllocationPathEdgeKeys, renderedEdgeByKey],
  );
  const renderedNodes = useMemo(
    () => Object.values(layoutProjection.nodes).map((node) => renderedNode(
      node,
      nodeVisualScale,
      node.id === pathStartNodeId && pathStartClassName ? pathStartClassName : rootClassNameByNodeId.get(node.id),
    )),
    [layoutProjection.nodes, nodeVisualScale, pathStartClassName, pathStartNodeId, rootClassNameByNodeId],
  );
  const renderedNodeById = useMemo(
    () => new Map(renderedNodes.map((node) => [node.node.id, node])),
    [renderedNodes],
  );
  // The small fixture and debug views retain individual edge and icon detail.
  const dense = renderedNodes.length > detailThreshold && !debug.showEdgeRoutes && !debug.showEdgeRouteLabels;
  const [iconIds, setIconIds] = useState(() => new Set<string>());
  const detailNodes = useRef(renderedNodes);
  detailNodes.current = renderedNodes;
  const refreshDetail = useCallback(() => {
    const svg = svgRef.current;
    const matrix = viewportRef.current?.getScreenCTM?.();
    if (!svg || !matrix || !matrix.a || detailNodes.current.length <= detailThreshold) return;
    const bounds = svg.getBoundingClientRect();
    const next = visibleIconIds(detailNodes.current, {
      scale: matrix.a, x: matrix.e - bounds.left, y: matrix.f - bounds.top,
    }, bounds.width, bounds.height);
    setIconIds(current => current.size === next.size && [...next].every(id => current.has(id)) ? current : next);
  }, []);
  useEffect(() => {
    if (!dense || !svgRef.current) return;
    if (typeof ResizeObserver === "undefined") {
      refreshDetail();
      return;
    }
    // The initial resize notification runs with layout already computed.
    const observer = new ResizeObserver(refreshDetail);
    observer.observe(svgRef.current);
    return () => observer.disconnect();
  }, [dense, refreshDetail, renderedNodes, viewBox]);
  const inspectionRegions = useMemo(() => buildAscendancyInspectionRegions(renderedNodes, activeAscendancyId, nodeVisualScale), [renderedNodes, activeAscendancyId, nodeVisualScale]);
  const searchMatchNodes = useMemo(
    () => renderedNodesForIds(searchMatchNodeIds, renderedNodeById),
    [renderedNodeById, searchMatchNodeIds],
  );
  const searchFocusedNode = searchFocusedNodeId ? renderedNodeById.get(searchFocusedNodeId) : undefined;
  const locatedPosition = passiveToLocate ? renderedNodeById.get(passiveToLocate.id)?.node.position : undefined;
  const locatedX = locatedPosition?.x;
  const locatedY = locatedPosition?.y;

  useEffect(() => {
    applyViewportTransform(viewportRef.current, viewportTransform.current);
  }, [graph]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || locatedX === undefined || locatedY === undefined) return;
    const rect = svg.getBoundingClientRect();
    const centerY = rect.top + rect.height / 2;
    const center = clientPointToSvg(svg, rect.left + rect.width / 2, centerY);
    const scale = Math.max(3, viewportTransform.current.scale);
    const nextTransform = { x: center.x - locatedX * scale, y: center.y - locatedY * scale, scale };
    viewportTransform.current = nextTransform;
    applyViewportTransform(viewportRef.current, nextTransform);
    refreshDetail();
    const scrollBounds = svg.closest(".workspace")?.getBoundingClientRect();
    const visibleTop = Math.max(0, scrollBounds?.top ?? 0);
    const visibleBottom = Math.min(window.innerHeight, scrollBounds?.bottom ?? window.innerHeight);
    if (centerY < visibleTop || centerY > visibleBottom) svg.scrollIntoView?.({ block: "center" });
  }, [locatedX, locatedY, passiveToLocate, refreshDetail]);

  useEffect(() => () => {
    if (viewportMovingTimer.current !== undefined) {
      window.clearTimeout(viewportMovingTimer.current);
    }
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    // React's delegated wheel listener is passive; use a local listener so zoom
    // can cancel page scrolling without browser warnings.
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const pointer = clientPointToSvg(svg, event.clientX, event.clientY);
      zoomViewport(event.deltaY > 0 ? 1 / viewportZoomStep : viewportZoomStep, pointer);
    };
    svg.addEventListener("wheel", handleWheel, { passive: false });
    return () => svg.removeEventListener("wheel", handleWheel);
  }, []);

  function zoomViewport(scaleFactor: number, pivot: Point) {
    const current = viewportTransform.current;
    const scale = clampViewportScale(current.scale * scaleFactor);
    const scaleRatio = scale / current.scale;

    setViewportTransform({
      x: pivot.x - (pivot.x - current.x) * scaleRatio,
      y: pivot.y - (pivot.y - current.y) * scaleRatio,
      scale,
    });
  }

  function zoomViewportAtCenter(scaleFactor: number) {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const center = clientPointToSvg(svg, rect.left + rect.width / 2, rect.top + rect.height / 2);
    zoomViewport(scaleFactor, center);
  }

  function handlePointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.button === 2) return;
    const id = ascendancyIdFromTarget(event.target);
    pendingAscendancyPress.current = id && id !== activeAscendancyId ? {
      id, touch: event.pointerType === "touch",
      nodeId: (event.target as Element).closest("[data-node-id]")?.getAttribute("data-node-id") ?? undefined,
    } : null;
    if (pendingAscendancyPress.current) pendingNodePress.current = null;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    lastPointer.current = {
      point: clientPointToSvg(event.currentTarget, event.clientX, event.clientY),
      startX: event.clientX,
      startY: event.clientY,
      dragged: false,
    };
  }

  function handlePointerMove(event: PointerEvent<SVGSVGElement>) {
    if (!lastPointer.current) {
      if (event.pointerType !== "touch") inspection.setPointer(ascendancyIdFromTarget(event.target));
      return;
    }
    const startDx = event.clientX - lastPointer.current.startX;
    const startDy = event.clientY - lastPointer.current.startY;
    const dragged = lastPointer.current.dragged || Math.hypot(startDx, startDy) > 4;
    const point = clientPointToSvg(event.currentTarget, event.clientX, event.clientY);
    const dx = point.x - lastPointer.current.point.x;
    const dy = point.y - lastPointer.current.point.y;

    lastPointer.current = {
      point,
      startX: lastPointer.current.startX,
      startY: lastPointer.current.startY,
      dragged,
    };
    if (dragged) suppressNextNodeClick.current = true;

    if (!dragged) return;
    inspection.clear();

    const current = viewportTransform.current;
    setViewportTransform({
      ...current,
      x: current.x + dx,
      y: current.y + dy,
    });
  }

  function handlePointerUp(event: PointerEvent<SVGSVGElement>) {
    const dragged = lastPointer.current?.dragged;
    const pendingPress = pendingNodePress.current;
    const ascendancyPress = pendingAscendancyPress.current;
    releasePointerCapture(event.currentTarget, event.pointerId);
    lastPointer.current = null;
    pendingNodePress.current = null;
    pendingAscendancyPress.current = null;
    if (dragged) {
      window.setTimeout(() => {
        suppressNextNodeClick.current = false;
      }, 0);
      return;
    }
    if (ascendancyPress) {
      if (ascendancyPress.touch) inspection.pinTouch(ascendancyPress.id);
      else inspection.setPointer(ascendancyPress.id);
      const node = ascendancyPress.nodeId ? graph.nodes[ascendancyPress.nodeId] : undefined;
      if (node) showTooltip(node, tooltipPositionFromClientPoint(event.clientX, event.clientY));
      else hideTooltip();
      suppressNextNodeClick.current = true;
      window.setTimeout(() => { suppressNextNodeClick.current = false; }, 0);
      return;
    }
    if (pendingPress) {
      suppressNextNodeClick.current = true;
      if (pendingPress.action === "add-build-goal") {
        onAddBuildGoalRef.current?.(pendingPress.nodeId);
      } else {
        onSelectNodeRef.current(pendingPress.nodeId);
      }
      window.setTimeout(() => {
        suppressNextNodeClick.current = false;
      }, 0);
    }
  }

  function handlePointerCancel(event: PointerEvent<SVGSVGElement>) {
    releasePointerCapture(event.currentTarget, event.pointerId);
    lastPointer.current = null;
    pendingNodePress.current = null;
    pendingAscendancyPress.current = null;
    inspection.clear();
  }

  function setViewportTransform(nextTransform: ViewportTransform) {
    viewportTransform.current = nextTransform;
    applyViewportTransform(viewportRef.current, nextTransform);
    markViewportMoving();
  }

  function resetViewportTransform() {
    setViewportTransform({ ...initialViewportTransform });
  }

  function markViewportMoving() {
    rootRef.current?.classList.add("viewport-moving");
    if (viewportMovingTimer.current !== undefined) {
      window.clearTimeout(viewportMovingTimer.current);
    }
    viewportMovingTimer.current = window.setTimeout(() => {
      rootRef.current?.classList.remove("viewport-moving");
      viewportMovingTimer.current = undefined;
      refreshDetail();
    }, viewportMovingIdleMs);
  }

  const handleBeginNodePress = useCallback((nodeId: string, event: PointerEvent<SVGGraphicsElement>) => {
    if (event.button !== 0) return;

    pendingNodePress.current = {
      nodeId,
      action: event.ctrlKey && onAddBuildGoalRef.current ? "add-build-goal" : "select",
    };
  }, []);

  const showTooltip = useCallback((node: TreeNode, position: Point) => {
    const tooltip = tooltipRef.current;
    const titleElement = tooltipTitleRef.current;
    const statsElement = tooltipStatsRef.current;
    if (!tooltip || !titleElement || !statsElement) return;

    titleElement.textContent = node.name ?? node.id;
    statsElement.replaceChildren(...tooltipStatElements(node));
    const upgrade = heatmapRef.current?.get(node.id);
    if (upgrade) statsElement.append(tooltipLineElement(
      "Build Focus +" + formatGain(upgrade.gain) + " Ã‚Â· " + upgrade.cost + (upgrade.cost === 1 ? " pt" : " pts")
        + " Ã‚Â· " + formatGain(upgrade.perPoint) + "/pt", "upgrade-tooltip"));
    tooltip.style.left = `${position.x}px`;
    tooltip.style.top = `${position.y}px`;
    tooltip.hidden = false;
  }, []);

  const showTooltipAtPointer = useCallback((node: TreeNode, event: MouseEvent<SVGGraphicsElement> | PointerEvent<SVGGraphicsElement>) => {
    showTooltip(node, tooltipPositionFromClientPoint(event.clientX, event.clientY));
  }, [showTooltip]);

  const showTooltipAtElement = useCallback((node: TreeNode, element: SVGGraphicsElement) => {
    showTooltip(node, tooltipPositionFromElement(element));
  }, [showTooltip]);

  const hideTooltip = useCallback(() => {
    if (tooltipRef.current) {
      tooltipRef.current.hidden = true;
    }
  }, []);

  const inspection = useAscendancyInspection(rootRef, layoutProjection.nodes, activeAscendancyId, hideTooltip);

  const handleSelectNode = useCallback((nodeId: string) => {
    if (suppressNextNodeClick.current) {
      suppressNextNodeClick.current = false;
      return;
    }
    const { graph: currentGraph, activeAscendancyId: activeId } = interactionContext.current;
    const node = currentGraph.nodes[nodeId];
    if (node?.flags.ascendancy && node.ascendancy?.id && node.ascendancy.id !== activeId) {
      inspection.reveal(node.ascendancy.id);
      return;
    }
    onSelectNodeRef.current(nodeId);
  }, [inspection.reveal]);

  const handleHoverNode = useCallback((nodeId: string | undefined) => {
    const { graph: currentGraph, activeAscendancyId: activeId } = interactionContext.current;
    const node = nodeId ? currentGraph.nodes[nodeId] : undefined;
    if (node?.flags.ascendancy && node.ascendancy?.id !== activeId) nodeId = undefined;
    onHoverNodeRef.current?.(nodeId);
  }, []);

  // Search markers, heat rings and ranking updates can change independently
  // of the thousands of interactive nodes underneath them.
  const nodeLayer = useMemo(() => (
    // Replace the sample layer in one insertion. Reconciling thousands
    // of individual siblings against the sample is quadratic.
    <g className="node-layer" key={dense ? "dense" : "full"}>
      {renderedNodes.map((node) => (
        <ButtonNode
          key={node.node.id}
          renderedNode={node}
          dense={dense}
          compact={dense && !iconIds.has(node.node.id) && !node.node.flags.classStart}
          selected={node.node.id === selectedNodeId}
          pathStart={node.node.id === pathStartNodeId}
          ascendancyClass={nodeAscendancyClass(node.node, activeAscendancyId, pathStartClassName)}
          weaponSetClass={weaponSetNodeClass(
            node.node.id,
            weaponSet1NodeIds,
            weaponSet2NodeIds,
            activeAllocationMode,
          )}
          noAllocationPath={node.node.id === noAllocationPathNodeId}
          nodeVisualScale={nodeVisualScale}
          buildGoal={buildGoalNodeIds?.has(node.node.id) ?? false}
          allocated={allocatedNodeIds?.has(node.node.id) ?? false}
          allocationPath={allocationPathNodeIds?.has(node.node.id) ?? false}
          hoverAllocationPath={hoverAllocationPathNodeIds?.has(node.node.id) ?? false}
          debug={debug}
          orphan={debug.highlightOrphans && !connectedNodeIds.has(node.node.id)}
          onShowTooltipAtPointer={showTooltipAtPointer}
          onShowTooltipAtElement={showTooltipAtElement}
          onHideTooltip={hideTooltip}
          onHoverNode={handleHoverNode}
          onBeginNodePress={handleBeginNodePress}
          onSelectNode={handleSelectNode}
        />
      ))}
    </g>
  ), [
    renderedNodes, dense, iconIds, selectedNodeId, pathStartNodeId, activeAscendancyId, pathStartClassName,
    weaponSet1NodeIds, weaponSet2NodeIds, activeAllocationMode, noAllocationPathNodeId, nodeVisualScale,
    buildGoalNodeIds, allocatedNodeIds, allocationPathNodeIds, hoverAllocationPathNodeIds, debug, connectedNodeIds,
    showTooltipAtPointer, showTooltipAtElement, hideTooltip, handleHoverNode, handleBeginNodePress, handleSelectNode,
  ]);

  return (
    <div ref={rootRef} className={`tree-viewer${activeAscendancyId ? " has-active-ascendancy" : ""}`}
      onFocusCapture={event => {
        inspection.setFocus(ascendancyIdFromTarget(event.target));
        if ((event.target as Element).classList.contains("ascendancy-inspection-hit")) hideTooltip();
      }}
      onBlurCapture={event => inspection.setFocus(rootRef.current?.contains(event.relatedTarget as Node) ? ascendancyIdFromTarget(event.relatedTarget) : undefined)}>
      <div className="viewport-toolbar" role="toolbar" aria-label="Tree viewport controls">
        <button
          className="tool-button viewport-button"
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => zoomViewportAtCenter(1 / viewportZoomStep)}
        >
          <Minus size={18} aria-hidden="true" />
        </button>
        <button
          className="tool-button viewport-button"
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => zoomViewportAtCenter(viewportZoomStep)}
        >
          <Plus size={18} aria-hidden="true" />
        </button>
        <button
          className="tool-button viewport-button"
          type="button"
          aria-label="Fit tree"
          title="Fit tree"
          onClick={resetViewportTransform}
        >
          <Maximize size={18} aria-hidden="true" />
        </button>
        {viewportSettings}
      </div>
      <div className="ascendancy-inspection-name" role="status" aria-live="polite" aria-atomic="true" hidden />
      <NodeTooltipShell
        tooltipRef={tooltipRef}
        titleRef={tooltipTitleRef}
        statsRef={tooltipStatsRef}
      />
      <svg
        ref={svgRef}
        className="tree-svg"
        viewBox={viewBox}
        role="img"
        aria-label="PoE2 passive skill tree"
        onPointerDown={handlePointerDown}
        onContextMenu={event => {
          const id = (event.target as Element).closest("[data-node-id]")?.getAttribute("data-node-id");
          if (!id || !onInspectTravelNodeRef.current || !isTravelAttributeNode(interactionContext.current.graph.nodes[id])) return;
          event.preventDefault();
          hideTooltip();
          onInspectTravelNodeRef.current(id);
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerOver={event => { if (event.pointerType !== "touch" && !lastPointer.current?.dragged) inspection.setPointer(ascendancyIdFromTarget(event.target)); }}
        onPointerOut={event => { if (event.pointerType !== "touch") inspection.setPointer(ascendancyIdFromTarget(event.relatedTarget)); }}
        onPointerLeave={() => inspection.setPointer(undefined)}
        onKeyDown={event => {
          if (event.key === "ContextMenu" || event.shiftKey && event.key === "F10") {
            const id = (event.target as Element).closest("[data-node-id]")?.getAttribute("data-node-id");
            if (id && onInspectTravelNodeRef.current && isTravelAttributeNode(interactionContext.current.graph.nodes[id])) {
              event.preventDefault();
              hideTooltip();
              onInspectTravelNodeRef.current(id);
            }
          }
          if ((event.key === "Enter" || event.key === " ") && (event.target as Element).classList.contains("ascendancy-inspection-hit")) event.preventDefault();
        }}
      >
        <defs>
          <clipPath id={nodeIconClipPathId} className="node-icon-clip" clipPathUnits="objectBoundingBox">
            <circle cx="0.5" cy="0.5" r={nodeIconClipRadius} />
          </clipPath>
        </defs>
        <g ref={viewportRef} transform={formatViewportTransform(viewportTransform.current)}>
          <g className="ascendancy-inspection-layer">
            {inspectionRegions.map(region => <rect key={region.id} className="ascendancy-inspection-hit" data-ascendancy-id={region.id}
              x={region.minX} y={region.minY} width={region.maxX - region.minX} height={region.maxY - region.minY} rx={40 * nodeVisualScale}
              role="button" tabIndex={0} aria-label={`Inspect ${region.name} ascendancy`} />)}
          </g>
          <g className="edge-layer">
            {dense ? <BackgroundEdges edges={renderedEdges} /> : renderedEdges.map((edge) => (
              <path
                key={edge.id}
                className={edgeClassName(edge, allocatedEdgeKeys, allocationPathEdgeKeys, hoverAllocationPathEdgeKeys, debug)}
                d={edge.path}
                data-ascendancy-id={edge.ascendancyId}
                data-route-orbit={debug.showEdgeRoutes ? edge.routeOrbit : undefined}
              />
            ))}
          </g>
          <g className="allocated-highlight-layer" aria-hidden="true">
            {allocatedHighlightEdges.map((edge) => (
              <path
                key={`${edge.id}-allocated-highlight`}
                className="allocated-edge"
                d={edge.path}
              />
            ))}
          </g>
          <g className="weapon-set-highlight-layer" aria-hidden="true">
            {weaponSet1HighlightEdges.map((edge) => (
              <path
                key={`${edge.id}-weapon-set-1-highlight`}
                className={weaponSetEdgeClassName(1, activeAllocationMode)}
                d={edge.path}
              />
            ))}
            {weaponSet2HighlightEdges.map((edge) => (
              <path
                key={`${edge.id}-weapon-set-2-highlight`}
                className={weaponSetEdgeClassName(2, activeAllocationMode)}
                d={edge.path}
              />
            ))}
          </g>
          <g className="path-highlight-layer" aria-hidden="true">
            {allocationPathHighlightEdges.map((edge) => (
              <path
                key={`${edge.id}-path-highlight`}
                className="allocation-path-edge"
                d={edge.path}
              />
            ))}
          </g>
          <g className="hover-path-highlight-layer" aria-hidden="true">
            {hoverAllocationPathHighlightEdges.map((edge) => (
              <path
                key={`${edge.id}-hover-path-highlight`}
                className="hover-allocation-path-edge"
                d={edge.path}
              />
            ))}
          </g>
          {debug.showEdgeRoutes && debug.showEdgeRouteLabels ? (
            <g className="edge-label-layer" aria-hidden="true">
              {renderedEdges.flatMap((edge) => (
                edge.label ? [
                  <text
                    key={edge.id}
                    className="edge-route-label"
                    x={edge.labelPosition.x}
                    y={edge.labelPosition.y - 8}
                  >
                    {edge.label}
                  </text>,
                ] : []
              ))}
            </g>
          ) : null}
          <g className="search-highlight-layer" aria-hidden="true">
            {searchMatchNodes.map((node) => (
              <SearchMatchMarker key={`${node.node.id}-search-match`} renderedNode={node} nodeVisualScale={nodeVisualScale} ascendancyClass={nodeAscendancyClass(node.node, activeAscendancyId, pathStartClassName)} />
            ))}
          </g>
          <g className="search-focus-highlight-layer" aria-hidden="true">
            {searchFocusedNode ? (
              <SearchFocusMarker renderedNode={searchFocusedNode} nodeVisualScale={nodeVisualScale} ascendancyClass={nodeAscendancyClass(searchFocusedNode.node, activeAscendancyId, pathStartClassName)} />
            ) : null}
          </g>
          {upgradeHeatmap && <g className="upgrade-heatmap" aria-hidden="true" pointerEvents="none">
            {Array.from(upgradeHeatmap, ([id, { intensity }]) => {
              const target = renderedNodeById.get(id);
              if (!target) return null;
              const { x, y } = target.node.position;
              return <circle key={id} data-upgrade-id={id} cx={x} cy={y}
                r={target.visual.frameRadius + (14 + intensity * 5) * nodeVisualScale}
                fill="none" stroke={intensity >= 0.8 ? "#ffd27b" : intensity >= 0.45 ? "#81edbe" : "#62b5db"}
                strokeWidth={(8 + intensity * 9) * nodeVisualScale} opacity={0.65 + intensity * 0.35} />;
            })}
          </g>}
          {nodeLayer}
        </g>
      </svg>
    </div>
  );
}

// Edge overlays above the background keep their individual keys for all
// allocation modes. Batch only the static geometry, one path per ascendancy.
const BackgroundEdges = memo(function BackgroundEdges({ edges }: { edges: RenderedTreeEdge[] }) {
  const groups = new Map<string, { className: string; paths: string[] }>();
  for (const edge of edges) {
    const id = edge.ascendancyId ?? "";
    let group = groups.get(id);
    if (!group) {
      group = { className: "tree-edge " + (edge.ascendancyClass ?? ""), paths: [] };
      groups.set(id, group);
    }
    group.paths.push(edge.path);
  }
  return <>{Array.from(groups, ([id, group]) =>
    <path key={id} className={group.className} data-ascendancy-id={id || undefined} d={group.paths.join(" ")} />)}</>;
});

function buildAscendancyInspectionRegions(nodes: RenderedTreeNode[], activeId: string | undefined, scale: number) {
  const regions = new Map<string, { id: string; name: string; minX: number; maxX: number; minY: number; maxY: number }>();
  for (const { node, visual } of nodes) {
    if (!node.flags.ascendancy || !node.ascendancy || node.ascendancy.id === activeId) continue;
    const { id, name, className } = node.ascendancy;
    const padding = visual.frameRadius + 16 * scale + 40;
    const region = regions.get(id) ?? { id, name: `${className} - ${name}`, minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    region.minX = Math.min(region.minX, node.position.x - padding);
    region.maxX = Math.max(region.maxX, node.position.x + padding);
    region.minY = Math.min(region.minY, node.position.y - padding);
    region.maxY = Math.max(region.maxY, node.position.y + padding);
    regions.set(id, region);
  }
  return [...regions.values()].sort((a, b) => (b.maxX - b.minX) * (b.maxY - b.minY) - (a.maxX - a.minX) * (a.maxY - a.minY));
}

function projectActiveAscendancyLayout(
  graph: TreeGraph,
  activeAscendancyId: string | undefined,
): TreeLayoutProjection {
  if (!activeAscendancyId) {
    return { nodes: graph.nodes, groups: graph.groups };
  }

  const activeNodes = Object.values(graph.nodes).filter((node) => isActiveAscendancyLayoutNode(node, activeAscendancyId));
  if (activeNodes.length === 0) {
    return { nodes: graph.nodes, groups: graph.groups };
  }

  const activeCenter = centerOfPoints(activeNodes.map((node) => node.position));
  const mainCenter = mainTreeCenter(graph);
  const dx = mainCenter.x - activeCenter.x;
  const dy = mainCenter.y - activeCenter.y;
  if (dx === 0 && dy === 0) {
    return { nodes: graph.nodes, groups: graph.groups };
  }

  const activeNodeIds = new Set(activeNodes.map((node) => node.id));
  const nodes = { ...graph.nodes };
  for (const node of activeNodes) {
    nodes[node.id] = {
      ...node,
      position: translatePoint(node.position, dx, dy),
    };
  }

  const groups = { ...graph.groups };
  for (const group of Object.values(graph.groups)) {
    if (!group.position || !group.nodeIds.some((nodeId) => activeNodeIds.has(nodeId))) continue;
    groups[group.id] = {
      ...group,
      position: translatePoint(group.position, dx, dy),
    };
  }

  return { nodes, groups };
}

function isActiveAscendancyLayoutNode(node: TreeNode, activeAscendancyId: string): boolean {
  return Boolean(node.flags.ascendancy && node.ascendancy?.id === activeAscendancyId);
}

function mainTreeCenter(graph: TreeGraph): Point {
  const mainClassStartNodes = Object.values(graph.classStarts)
    .map((nodeId) => graph.nodes[nodeId])
    .filter((node): node is TreeNode => Boolean(node && node.flags.classStart && !node.flags.ascendancy));
  if (mainClassStartNodes.length >= 3) {
    return averagePoint(mainClassStartNodes.map((node) => node.position));
  }

  const mainTreeNodes = Object.values(graph.nodes).filter((node) => !node.flags.ascendancy);
  if (mainTreeNodes.length > 0) {
    return centerOfPoints(mainTreeNodes.map((node) => node.position));
  }

  return {
    x: (graph.bounds.minX + graph.bounds.maxX) / 2,
    y: (graph.bounds.minY + graph.bounds.maxY) / 2,
  };
}

function centerOfPoints(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };

  let minX = points[0].x;
  let maxX = points[0].x;
  let minY = points[0].y;
  let maxY = points[0].y;
  for (const point of points.slice(1)) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }

  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
  };
}

function averagePoint(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };

  const total = points.reduce(
    (sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }),
    { x: 0, y: 0 },
  );
  return {
    x: total.x / points.length,
    y: total.y / points.length,
  };
}

function translatePoint(point: Point, dx: number, dy: number): Point {
  return {
    x: roundLayoutNumber(point.x + dx),
    y: roundLayoutNumber(point.y + dy),
  };
}

function roundLayoutNumber(value: number): number {
  return Number(value.toFixed(6));
}

function renderedNode(node: TreeNode, nodeVisualScale: number, classStartNameOverride?: string): RenderedTreeNode {
  const typeClass = nodeClass(node);
  const art = classStartIconArt(node, classStartNameOverride) ?? node.art;
  return {
    node,
    typeClass,
    visual: nodeVisual(node, typeClass, nodeVisualScale),
    label: node.name ?? node.id,
    iconPath: art?.icon
      ? passiveIconPublicPath(art.icon, art.assetKey)
      : undefined,
  };
}

const classStartIconArtByName: Record<string, NonNullable<TreeNode["art"]>> = {
  DUELIST: {
    icon: "Art/2DArt/SkillIcons/ExplosiveGrenade.dds",
    assetKey: "art-2dart-skillicons-explosivegrenade",
  },
  MERCENARY: {
    icon: "Art/2DArt/SkillIcons/ExplosiveGrenade.dds",
    assetKey: "art-2dart-skillicons-explosivegrenade",
  },
  MARAUDER: {
    icon: "Art/2DArt/SkillIcons/passives/Warrior.dds",
    assetKey: "art-2dart-skillicons-passives-warrior",
  },
  WARRIOR: {
    icon: "Art/2DArt/SkillIcons/passives/Warrior.dds",
    assetKey: "art-2dart-skillicons-passives-warrior",
  },
  RANGER: {
    icon: "Art/2DArt/SkillIcons/passives/Hunter.dds",
    assetKey: "art-2dart-skillicons-passives-hunter",
  },
  HUNTRESS: {
    icon: "Art/2DArt/SkillIcons/passives/Hunter.dds",
    assetKey: "art-2dart-skillicons-passives-hunter",
  },
  TEMPLAR: {
    icon: "Art/2DArt/SkillIcons/passives/DruidGenericShapeshiftNode.dds",
    assetKey: "art-2dart-skillicons-passives-druidgenericshapeshiftnode",
  },
  DRUID: {
    icon: "Art/2DArt/SkillIcons/passives/DruidGenericShapeshiftNode.dds",
    assetKey: "art-2dart-skillicons-passives-druidgenericshapeshiftnode",
  },
  WITCH: {
    icon: "Art/2DArt/SkillIcons/WitchBoneStorm.dds",
    assetKey: "art-2dart-skillicons-witchbonestorm",
  },
  SORCERESS: {
    icon: "Art/2DArt/SkillIcons/passives/SorceressInvocationSpellsKeystone.dds",
    assetKey: "art-2dart-skillicons-passives-sorceressinvocationspellskeystone",
  },
  SIX: {
    icon: "Art/2DArt/SkillIcons/passives/MonkElementalChakra.dds",
    assetKey: "art-2dart-skillicons-passives-monkelementalchakra",
  },
  MONK: {
    icon: "Art/2DArt/SkillIcons/passives/MonkElementalChakra.dds",
    assetKey: "art-2dart-skillicons-passives-monkelementalchakra",
  },
};

function classStartIconArt(node: TreeNode, classNameOverride?: string): TreeNode["art"] | undefined {
  if (!node.flags.classStart || node.flags.ascendancy) return undefined;
  const className = (classNameOverride ?? node.name)?.trim().toUpperCase();
  return className ? classStartIconArtByName[className] : undefined;
}

function renderedNodesForIds(
  nodeIds: ReadonlySet<string> | undefined,
  renderedNodeById: ReadonlyMap<string, RenderedTreeNode>,
): RenderedTreeNode[] {
  if (!nodeIds || nodeIds.size === 0) return [];
  const nodes: RenderedTreeNode[] = [];
  for (const nodeId of nodeIds) {
    const node = renderedNodeById.get(nodeId);
    if (node) nodes.push(node);
  }
  return nodes;
}

function renderedEdgesForKeys(
  edgeKeys: ReadonlySet<string> | undefined,
  renderedEdgeByKey: ReadonlyMap<string, RenderedTreeEdge>,
): RenderedTreeEdge[] {
  if (!edgeKeys || edgeKeys.size === 0) return [];
  const edges: RenderedTreeEdge[] = [];
  for (const edgeKey of edgeKeys) {
    const edge = renderedEdgeByKey.get(edgeKey);
    if (edge) edges.push(edge);
  }
  return edges;
}

function edgeClassName(
  edge: RenderedTreeEdge,
  allocatedEdgeKeys: ReadonlySet<string> | undefined,
  allocationPathEdgeKeys: ReadonlySet<string> | undefined,
  hoverAllocationPathEdgeKeys: ReadonlySet<string> | undefined,
  debug: DebugOverlayState,
): string {
  const classNames = ["tree-edge"];
  if (allocatedEdgeKeys?.has(edge.key)) classNames.push("allocated");
  if (debug.showEdgeRoutes) classNames.push("edge-route-debug", edge.routeClass);
  if (edge.ascendancyClass) classNames.push(edge.ascendancyClass);
  if (allocationPathEdgeKeys?.has(edge.key)) classNames.push("allocation-path");
  if (hoverAllocationPathEdgeKeys?.has(edge.key)) classNames.push("hover-allocation-path");
  return classNames.join(" ");
}

function nodeAscendancyClass(node: TreeNode, activeAscendancyId: string | undefined, pathStartClassName: string | undefined): string | undefined {
  if (!node.flags.ascendancy) return undefined;
  if (activeAscendancyId && node.ascendancy?.id === activeAscendancyId) return "active-ascendancy";
  return `inactive-ascendancy${!activeAscendancyId && belongsToPathStartClass(node, pathStartClassName) ? " class-ascendancy" : ""}`;
}

function belongsToPathStartClass(node: TreeNode, className: string | undefined): boolean {
  return Boolean(className && node.ascendancy?.className.trim().toLowerCase() === className.trim().toLowerCase());
}

function weaponSetNodeClass(
  nodeId: string,
  weaponSet1NodeIds: ReadonlySet<string> | undefined,
  weaponSet2NodeIds: ReadonlySet<string> | undefined,
  activeAllocationMode: AllocationMode,
): string | undefined {
  const inWeaponSet1 = weaponSet1NodeIds?.has(nodeId) ?? false;
  const inWeaponSet2 = weaponSet2NodeIds?.has(nodeId) ?? false;
  if (!inWeaponSet1 && !inWeaponSet2) return undefined;

  const classNames = ["weapon-set-node"];
  if (inWeaponSet1 && inWeaponSet2) classNames.push("weapon-set-both");
  else if (inWeaponSet1) classNames.push("weapon-set-1");
  else classNames.push("weapon-set-2");

  if (
    (activeAllocationMode === "weapon1" && inWeaponSet1)
    || (activeAllocationMode === "weapon2" && inWeaponSet2)
  ) {
    classNames.push("active-weapon-set-node");
  } else {
    classNames.push("inactive-weapon-set-node");
  }

  return classNames.join(" ");
}

function weaponSetEdgeClassName(weaponSetId: 1 | 2, activeAllocationMode: AllocationMode): string {
  const active = activeAllocationMode === `weapon${weaponSetId}`;
  return [
    "weapon-set-edge",
    `weapon-set-${weaponSetId}-edge`,
    active ? "active-weapon-set-edge" : "inactive-weapon-set-edge",
  ].join(" ");
}

function edgeAscendancyClass(
  from: TreeNode,
  to: TreeNode,
  activeAscendancyId: string | undefined,
  pathStartClassName: string | undefined,
): string | undefined {
  if (!from.flags.ascendancy || !to.flags.ascendancy) return undefined;
  const fromAscendancyId = from.ascendancy?.id;
  const toAscendancyId = to.ascendancy?.id;
  if (!fromAscendancyId || fromAscendancyId !== toAscendancyId) return undefined;
  if (fromAscendancyId === activeAscendancyId) return "active-ascendancy-edge";
  return `inactive-ascendancy-edge${!activeAscendancyId && belongsToPathStartClass(from, pathStartClassName) ? " class-ascendancy-edge" : ""}`;
}

function shouldDrawEdge(from: TreeNode | undefined, to: TreeNode | undefined): boolean {
  if (!from || !to) return false;
  if (edgeLength(from, to) > maxVisibleEdgeLength) return false;
  return !(from.flags.classStart && to.flags.classStart);
}

function edgeLength(from: TreeNode, to: TreeNode): number {
  return Math.hypot(to.position.x - from.position.x, to.position.y - from.position.y);
}

function midpoint(from: TreeNode, to: TreeNode): Point {
  return {
    x: (from.position.x + to.position.x) / 2,
    y: (from.position.y + to.position.y) / 2,
  };
}

function edgeRouteClass(edge: TreeEdge): string {
  const orbit = edge.connectionOrbit;
  if (orbit === undefined) return "edge-route-unknown";
  if (orbit === 0) return "edge-route-zero";
  if (orbit === 2147483647) return "edge-route-sentinel";
  return orbit > 0 ? "edge-route-positive" : "edge-route-negative";
}

function formatEdgeRouteLabel(connectionOrbit: number | undefined): string | undefined {
  if (connectionOrbit === undefined || connectionOrbit === 0) return undefined;
  if (connectionOrbit === 2147483647) return "max";
  return connectionOrbit > 0 ? `+${connectionOrbit}` : String(connectionOrbit);
}

function applyViewportTransform(layer: SVGGElement | null, transform: ViewportTransform) {
  layer?.setAttribute("transform", formatViewportTransform(transform));
}

function formatViewportTransform(transform: ViewportTransform): string {
  return `translate(${formatTransformNumber(transform.x)} ${formatTransformNumber(transform.y)}) scale(${formatTransformNumber(transform.scale)})`;
}

function clampViewportScale(scale: number): number {
  return Math.min(maxViewportScale, Math.max(minViewportScale, scale));
}

function releasePointerCapture(svg: SVGSVGElement, pointerId: number) {
  if (svg.hasPointerCapture?.(pointerId) ?? true) {
    svg.releasePointerCapture?.(pointerId);
  }
}

function formatTransformNumber(value: number): string {
  return Number(value.toFixed(6)).toString();
}

function clientPointToSvg(svg: SVGSVGElement, clientX: number, clientY: number): Point {
  const point = svg.createSVGPoint?.();
  const screenMatrix = svg.getScreenCTM?.();
  if (!point || !screenMatrix) return { x: clientX, y: clientY };

  point.x = clientX;
  point.y = clientY;
  const svgPoint = point.matrixTransform(screenMatrix.inverse());
  return { x: svgPoint.x, y: svgPoint.y };
}

type ButtonNodeProps = {
  dense: boolean;
  compact: boolean;
  renderedNode: RenderedTreeNode;
  selected: boolean;
  pathStart: boolean;
  ascendancyClass?: string;
  weaponSetClass?: string;
  noAllocationPath: boolean;
  nodeVisualScale: number;
  buildGoal: boolean;
  allocated: boolean;
  allocationPath: boolean;
  hoverAllocationPath: boolean;
  debug: DebugOverlayState;
  orphan: boolean;
  onShowTooltipAtPointer: (node: TreeNode, event: MouseEvent<SVGGraphicsElement> | PointerEvent<SVGGraphicsElement>) => void;
  onShowTooltipAtElement: (node: TreeNode, element: SVGGraphicsElement) => void;
  onHideTooltip: () => void;
  onHoverNode?: (nodeId: string | undefined) => void;
  onBeginNodePress: (nodeId: string, event: PointerEvent<SVGGraphicsElement>) => void;
  onSelectNode: (nodeId: string) => void;
};

const ButtonNode = memo(function ButtonNode({
  renderedNode,
  dense,
  compact,
  selected,
  pathStart,
  ascendancyClass,
  weaponSetClass,
  noAllocationPath,
  nodeVisualScale,
  buildGoal,
  allocated,
  allocationPath,
  hoverAllocationPath,
  debug,
  orphan,
  onShowTooltipAtPointer,
  onShowTooltipAtElement,
  onHideTooltip,
  onHoverNode,
  onBeginNodePress,
  onSelectNode,
}: ButtonNodeProps) {
  const { node, typeClass, visual, label, iconPath } = renderedNode;
  const radius = visual.coreRadius;
  const dot = compact && !selected && !allocated && !allocationPath && !hoverAllocationPath && !buildGoal
    && !weaponSetClass && !noAllocationPath && !pathStart && !orphan && !debug.highlightMissingStats && !debug.showNodeIds;
  const iconClipPathId = iconPath ? nodeIconClipPathId : undefined;
  const missingStats = debug.highlightMissingStats && node.stats.length === 0 && !isStatlessNodeAllowed(node);
  const handleSelect = () => onSelectNode(node.id);
  const handleKeyDown = (event: KeyboardEvent<SVGGraphicsElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onShowTooltipAtElement(node, event.currentTarget);
    handleSelect();
  };
  const handleMouseEnter = (event: MouseEvent<SVGGraphicsElement>) => {
    onHoverNode?.(event.ctrlKey ? undefined : node.id);
    onShowTooltipAtPointer(node, event);
  };
  const handleMouseLeave = () => {
    onHoverNode?.(undefined);
    onHideTooltip();
  };
  const handlePointerEnter = (event: PointerEvent<SVGGraphicsElement>) => {
    onHoverNode?.(event.ctrlKey ? undefined : node.id);
    onShowTooltipAtPointer(node, event);
  };
  const handlePointerLeave = () => {
    onHoverNode?.(undefined);
    onHideTooltip();
  };
  const handleFocus = (event: FocusEvent<SVGGraphicsElement>) => {
    onHoverNode?.(node.id);
    onShowTooltipAtElement(node, event.currentTarget);
  };
  const handleBlur = () => {
    onHoverNode?.(undefined);
    onHideTooltip();
  };

  const classes = `${typeClass} ${visual.accentClass}${ascendancyClass ? ` ${ascendancyClass}` : ""}${weaponSetClass ? ` ${weaponSetClass}` : ""}${selected ? " selected" : ""}${pathStart ? " path-start" : ""}${noAllocationPath ? " no-allocation-path" : ""}${buildGoal ? " build-goal" : ""}${allocated ? " allocated" : ""}${allocationPath ? " allocation-path" : ""}${hoverAllocationPath ? " hover-allocation-path" : ""}${missingStats ? " missing-stats" : ""}${orphan ? " orphan-node" : ""}`;
  const transform = `translate(${node.position.x} ${node.position.y})`;
  const ascendancyId = node.flags.ascendancy ? node.ascendancy?.id : undefined;
  const button = {
    "data-node-id": node.id,
    "data-ascendancy-id": ascendancyId,
    role: "button", tabIndex: 0, "aria-label": label, "aria-pressed": selected,
    onPointerDown: (event: PointerEvent<SVGGraphicsElement>) => onBeginNodePress(node.id, event),
    onClick: handleSelect, onKeyDown: handleKeyDown,
    onPointerEnter: handlePointerEnter, onPointerLeave: handlePointerLeave,
    onMouseEnter: handleMouseEnter, onMouseLeave: handleMouseLeave,
    onFocus: handleFocus, onBlur: handleBlur,
  };
  const art = !dot && (
    <>
      {orphan ? <circle className="debug-ring orphan-ring" r={radius + 14 * nodeVisualScale} /> : null}
      {missingStats ? <circle className="debug-ring missing-stats-ring" r={radius + 8 * nodeVisualScale} /> : null}
      {visual.haloRadius ? <circle className="node-halo" r={visual.haloRadius} /> : null}
      {buildGoal ? <circle className="build-goal-marker" r={visual.frameRadius + 52 * nodeVisualScale} /> : null}
      {pathStart ? <circle className="path-start-marker" r={visual.frameRadius + 44 * nodeVisualScale} /> : null}
      {hoverAllocationPath ? <circle className="hover-path-marker" r={visual.frameRadius + 24 * nodeVisualScale} /> : null}
      {noAllocationPath ? <circle className="no-path-marker" r={visual.frameRadius + 28 * nodeVisualScale} /> : null}
      {selected ? <circle className="target-marker" r={visual.frameRadius + 34 * nodeVisualScale} /> : null}
      <circle className="node-frame" r={visual.frameRadius} />
      <circle className="node-core" r={radius}>
        <title>{label}</title>
      </circle>
      {iconPath && (!compact || selected || pathStart) ? (
        <image
          className="node-icon"
          href={iconPath}
          x={-visual.iconSize / 2}
          y={-visual.iconSize / 2}
          width={visual.iconSize}
          height={visual.iconSize}
          clipPath={`url(#${iconClipPathId})`}
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        />
      ) : renderNodeGlyph(visual)}
      {debug.showNodeIds ? <text className="node-id-label" y={-radius - 8}>{node.id}</text> : null}
    </>
  );

  // One persistent hit target per passive. Adding artwork beside it never
  // remounts a focused button, even when hover or zoom changes its detail.
  if (dense) return (
    <>
      <circle {...button} className={`tree-node ${classes} ${dot ? "tree-dot" : "node-hit-target"}`}
        cx={node.position.x} cy={node.position.y}
        r={visual.frameRadius + (dot ? 0 : 16 * nodeVisualScale)}
        strokeWidth={dot ? 32 * nodeVisualScale : undefined} />
      {art && <g className={`node-art ${classes}`} transform={transform} aria-hidden="true"
        data-ascendancy-id={ascendancyId}>{art}</g>}
    </>
  );
  return (
    <g {...button} className={`tree-node node-art ${classes}`} transform={transform}>
      <circle className="node-hit-target" r={visual.frameRadius + 16 * nodeVisualScale} />
      {art}
    </g>
  );
});

function SearchMatchMarker({ renderedNode, nodeVisualScale, ascendancyClass }: { renderedNode: RenderedTreeNode; nodeVisualScale: number; ascendancyClass?: string }) {
  const { node, visual } = renderedNode;
  return (
    <g className={`search-match-node${ascendancyClass ? ` ${ascendancyClass}` : ""}`} data-ascendancy-id={node.flags.ascendancy ? node.ascendancy?.id : undefined} transform={`translate(${node.position.x} ${node.position.y})`}>
      <circle className="search-match-marker" r={visual.frameRadius + 7 * nodeVisualScale} />
      <circle className="search-match-core-marker" r={visual.coreRadius + 2 * nodeVisualScale} />
    </g>
  );
}

function SearchFocusMarker({ renderedNode, nodeVisualScale, ascendancyClass }: { renderedNode: RenderedTreeNode; nodeVisualScale: number; ascendancyClass?: string }) {
  const { node, visual } = renderedNode;
  return (
    <g className={`search-focus-node${ascendancyClass ? ` ${ascendancyClass}` : ""}`} data-ascendancy-id={node.flags.ascendancy ? node.ascendancy?.id : undefined} transform={`translate(${node.position.x} ${node.position.y})`}>
      <circle className="search-focus-marker" r={visual.frameRadius + 18 * nodeVisualScale} />
      <circle className="search-focus-core-marker" r={visual.coreRadius + 5 * nodeVisualScale} />
    </g>
  );
}

function NodeTooltipShell({
  tooltipRef,
  titleRef,
  statsRef,
}: {
  tooltipRef: RefObject<HTMLDivElement | null>;
  titleRef: RefObject<HTMLDivElement | null>;
  statsRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={tooltipRef}
      className="node-tooltip"
      role="tooltip"
      hidden
    >
      <div ref={titleRef} className="node-tooltip-title" />
      <div ref={statsRef} className="node-tooltip-stats" />
      <div className="node-tooltip-state">Unallocated</div>
    </div>
  );
}

function tooltipStatElements(node: TreeNode): HTMLDivElement[] {
  const elements = node.stats.map((stat) => tooltipLineElement(stat));
  const masteryEffects = node.masteryEffects ?? [];

  if (masteryEffects.length > 0) {
    elements.push(tooltipLineElement("Mastery choices", "node-tooltip-section-title"));
    for (const effect of masteryEffects) {
      for (const stat of effect.stats) {
        elements.push(tooltipLineElement(stat, "node-tooltip-mastery-stat"));
      }
    }
  }

  if (elements.length === 0) return [tooltipLineElement(nodeTypeLabel(node))];
  return elements;
}

function tooltipLineElement(text: string, className?: string): HTMLDivElement {
  const element = document.createElement("div");
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function tooltipPositionFromClientPoint(clientX: number, clientY: number): Point {
  return clampTooltipPosition({
    x: clientX + 18,
    y: clientY + 18,
  });
}

function tooltipPositionFromElement(element: SVGGraphicsElement): Point {
  const elementRect = element.getBoundingClientRect();

  return clampTooltipPosition({
    x: elementRect.right + 18,
    y: elementRect.top,
  });
}

function clampTooltipPosition(point: Point): Point {
  const viewportWidth = window.innerWidth || 1024;
  const viewportHeight = window.innerHeight || 768;
  const tooltipWidth = Math.min(520, viewportWidth - 24);
  const tooltipHeight = 210;
  const inset = 12;
  const maxX = Math.max(inset, viewportWidth - tooltipWidth - inset);
  const maxY = Math.max(inset, viewportHeight - tooltipHeight - inset);

  return {
    x: Math.min(Math.max(point.x, inset), maxX),
    y: Math.min(Math.max(point.y, inset), maxY),
  };
}

function nodeVisual(node: TreeNode, typeClass: string, nodeVisualScale: number): NodeVisual {
  const coreRadius = nodeRadius(node, nodeVisualScale);
  const frameInset = typeClass === "small" || typeClass === "attribute" ? 3 : 5;
  return {
    coreRadius,
    frameRadius: coreRadius + frameInset * nodeVisualScale,
    haloRadius: nodeHaloRadius(typeClass, coreRadius, nodeVisualScale),
    glyph: nodeGlyph(typeClass),
    accentClass: nodeAccentClass(node),
    iconSize: roundNodeVisualNumber(coreRadius * nodeIconSizeMultiplier),
  };
}

function nodeRadius(node: TreeNode, nodeVisualScale: number): number {
  if (node.flags.classStart) return 26 * nodeVisualScale;
  if (node.flags.keystone) return 36 * nodeVisualScale;
  if (node.flags.notable) return 18 * nodeVisualScale;
  if (node.flags.jewelSocket) return 16 * nodeVisualScale;
  return 10 * nodeVisualScale;
}

function nodeClass(node: TreeNode): string {
  if (node.flags.classStart) return "class-start";
  if (node.flags.keystone) return "keystone";
  if (node.flags.notable) return "notable";
  if (node.flags.jewelSocket) return "jewel-socket";
  if (node.flags.attribute) return "attribute";
  return "small";
}

function nodeTypeLabel(node: TreeNode): string {
  if (node.flags.classStart) return "Class start";
  if (node.flags.keystone) return "Keystone";
  if (node.flags.notable) return "Notable";
  if (node.flags.jewelSocket) return "Jewel socket";
  if (node.flags.mastery) return "Mastery";
  if (node.flags.ascendancy) return "Ascendancy passive";
  if (node.flags.attribute) return "Attribute";
  return "Small passive";
}

function nodeHaloRadius(typeClass: string, coreRadius: number, nodeVisualScale: number): number | undefined {
  if (typeClass === "class-start") return coreRadius + 12 * nodeVisualScale;
  if (typeClass === "keystone") return coreRadius + 10 * nodeVisualScale;
  if (typeClass === "notable" || typeClass === "jewel-socket") return coreRadius + 7 * nodeVisualScale;
  return undefined;
}

function nodeGlyph(typeClass: string): NodeGlyph | undefined {
  if (
    typeClass === "class-start"
    || typeClass === "keystone"
    || typeClass === "notable"
    || typeClass === "jewel-socket"
    || typeClass === "attribute"
  ) {
    return typeClass;
  }
  return undefined;
}

function nodeAccentClass(node: TreeNode): string {
  const text = nodeStatsAndChoicesText(node);
  if (text.includes("strength")) return "node-accent-strength";
  if (text.includes("dexterity")) return "node-accent-dexterity";
  if (text.includes("intelligence")) return "node-accent-intelligence";
  if (text.includes("critical")) return "node-accent-critical";
  if (text.includes("evasion")) return "node-accent-evasion";
  if (text.includes("energy shield")) return "node-accent-energy-shield";
  if (text.includes("armour")) return "node-accent-armour";
  if (text.includes("spell")) return "node-accent-spell";
  if (text.includes("minion")) return "node-accent-minion";
  if (text.includes("fire")) return "node-accent-fire";
  if (text.includes("cold")) return "node-accent-cold";
  if (text.includes("lightning")) return "node-accent-lightning";
  if (text.includes("chaos")) return "node-accent-chaos";
  return "node-accent-default";
}

function nodeStatsAndChoicesText(node: TreeNode): string {
  return [
    ...node.stats,
    ...(node.masteryEffects?.flatMap((effect) => effect.stats) ?? []),
  ].join(" ").toLowerCase();
}

function isStatlessNodeAllowed(node: TreeNode): boolean {
  return Boolean(
    node.flags.classStart
    || node.flags.jewelSocket
    || node.flags.mastery
    || node.flags.ascendancy
    || node.masteryEffects?.length,
  );
}

function renderNodeGlyph(visual: NodeVisual) {
  if (!visual.glyph) return null;

  const r = Math.round(visual.coreRadius * 0.48);
  const inner = Math.round(r * 0.42);
  const outer = Math.round(r * 0.82);
  const className = `node-glyph ${visual.glyph}-glyph`;

  if (visual.glyph === "class-start") {
    return (
      <path
        className={className}
        d={`M 0 ${-r} L 0 ${r} M ${-r} 0 L ${r} 0 M ${-outer} ${-outer} L ${outer} ${outer} M ${-outer} ${outer} L ${outer} ${-outer}`}
        aria-hidden="true"
      />
    );
  }

  if (visual.glyph === "keystone") {
    return (
      <path
        className={className}
        d={`M 0 ${-r} L ${inner} ${-inner} L ${r} 0 L ${inner} ${inner} L 0 ${r} L ${-inner} ${inner} L ${-r} 0 L ${-inner} ${-inner} Z`}
        aria-hidden="true"
      />
    );
  }

  if (visual.glyph === "notable") {
    return (
      <path
        className={className}
        d={`M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z`}
        aria-hidden="true"
      />
    );
  }

  if (visual.glyph === "jewel-socket") {
    return (
      <path
        className={className}
        d={`M 0 ${-r} L ${outer} ${-inner} L ${outer} ${inner} L 0 ${r} L ${-outer} ${inner} L ${-outer} ${-inner} Z`}
        aria-hidden="true"
      />
    );
  }

  return (
    <path
      className={className}
      d={`M ${-r} 0 L ${r} 0 M 0 ${-r} L 0 ${r}`}
      aria-hidden="true"
    />
  );
}

function roundNodeVisualNumber(value: number): number {
  return Math.round(value * 10) / 10;
}
