import { createBuildGoalsValidation } from "./buildGoalsValidation";
import { attributeBaselineKey, normalizeAttributeBaseline, type AttributeBaseline } from "./attributeTargets";
import { currentPassiveScoringVersion, normalizeRouteScoreVersion, routeScoreVersionsMatch, type RouteScoreVersion } from "./optimizedRouteChoice";
import { normalizePassiveOptimizationSettings, type PassiveOptimizationSettings } from "./passivePreferences";
import { createPassiveRouteScoring } from "./passiveRouteScoring";
import { countMainPassivePoints } from "./passivePointBudget";
import type { TreeGraph } from "./types";

export type AllocatedTreeScore = {
  score: number;
  pointCost: number;
  scoreVersion: RouteScoreVersion;
  contextKey: string;
};

export type AllocatedTreeScoreInputs = {
  graph: TreeGraph;
  nodeIds: string[];
  edgeKeys: string[];
  rootNodeId?: string;
  splitPersonality?: import("./splitPersonality").SplitPersonality;
  selectedAscendancyId?: string;
  allocatedAscendancyNodeIds?: string[];
  reservedNodeIds?: string[];
  settings: PassiveOptimizationSettings;
  attributeBaseline?: AttributeBaseline;
  scoreVersion: RouteScoreVersion;
};

const uniqueSorted = (values: string[]) => [...new Set(values)].sort();

export function allocatedTreeScoreContextKey(input: AllocatedTreeScoreInputs): string {
  const settings = normalizePassiveOptimizationSettings(input.settings);
  return JSON.stringify(["allocated-main-v1", uniqueSorted(input.nodeIds), uniqueSorted(input.edgeKeys),
    input.rootNodeId ?? input.nodeIds[0], input.selectedAscendancyId, uniqueSorted(input.allocatedAscendancyNodeIds ?? []),
    ...(input.splitPersonality ? [input.splitPersonality.socketId, input.splitPersonality.classId] : []),
    uniqueSorted(input.reservedNodeIds ?? []), settings.mode,
    settings.preferences.map(p => [p.id, p.weight]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    settings.focusSkillId, uniqueSorted(settings.supportGemIds ?? []), settings.socketedGrenadeId, settings.socketedProxySkillId,
    settings.preferences.some(p => p.id === "attributes") ? attributeBaselineKey(input.attributeBaseline) : "",
  ]);
}

export function currentAllocatedTreeScore(score: AllocatedTreeScore | undefined, input: AllocatedTreeScoreInputs): AllocatedTreeScore | undefined {
  return score && routeScoreVersionsMatch(score.scoreVersion, input.scoreVersion)
    && score.contextKey === allocatedTreeScoreContextKey(input) ? score : undefined;
}

export function prepareAllocatedTreeScoring(input: AllocatedTreeScoreInputs, snapshotHashes?: WeakMap<TreeGraph, string>) {
  const settings = normalizePassiveOptimizationSettings(input.settings);
  if (settings.mode !== "weighted" || !settings.preferences.length) {
    return { status: "error" as const, message: "Choose Build Focus and at least one effect before refreshing the tree score." };
  }
  if (input.scoreVersion.treeVersion !== input.graph.gameVersion || input.scoreVersion.scoringVersion !== currentPassiveScoringVersion) {
    return { status: "error" as const, message: "The tree or scoring version changed. Refresh with the current data." };
  }
  const nodeIds = [...new Set(input.nodeIds)];
  const root = input.rootNodeId ?? nodeIds[0];
  const baseline = settings.preferences.some(p => p.id === "attributes") ? normalizeAttributeBaseline(input.attributeBaseline) : undefined;
  const request = {
    graph: input.graph, baseNodeIds: nodeIds, baseEdgeKeys: [...new Set(input.edgeKeys)], goalNodeIds: [],
    splitPersonality: input.splitPersonality, rootNodeId: root, mode: "weighted" as const, preferences: settings.preferences, extraPointBudget: 0,
    treeFingerprint: input.scoreVersion.treeFingerprint,
    visibility: { selectedAscendancyId: input.selectedAscendancyId, allocatedAscendancyNodeIds: input.allocatedAscendancyNodeIds },
    excludedNodeIds: input.reservedNodeIds, focusSkillId: settings.focusSkillId, supportGemIds: settings.supportGemIds,
    socketedGrenadeId: settings.socketedGrenadeId, socketedProxySkillId: settings.socketedProxySkillId, attributeBaseline: baseline,
  };
  const validation = createBuildGoalsValidation(request, snapshotHashes);
  if (validation.issues.length) return { status: "error" as const, message: validation.issues[0].message };
  return { status: "success" as const, settings, request: validation.preparedRequest, nodeIds, root };
}

export function scoreAllocatedTree(input: AllocatedTreeScoreInputs):
  { status: "success"; score: AllocatedTreeScore } | { status: "error"; message: string } {
  const prepared = prepareAllocatedTreeScoring(input);
  if (prepared.status === "error") return prepared;
  const { request, nodeIds, root, settings } = prepared;
  // Class start and external attributes are context, not tree reward. No path search runs.
  const startIndexes = nodeIds.flatMap((id, index) => id === root || input.graph.nodes[id].flags.classStart ? [index] : []);
  const scorer = createPassiveRouteScoring(request, nodeIds, new Set(startIndexes), nodeIds.map(() => false), settings);
  const value = scorer.state(new Set(nodeIds.map((_, i) => i))).score;
  if (!Number.isFinite(value)) return { status: "error", message: "The current allocation could not be scored." };
  return { status: "success", score: { score: value, pointCost: countMainPassivePoints(input.graph, nodeIds),
    scoreVersion: { ...input.scoreVersion }, contextKey: allocatedTreeScoreContextKey(input) } };
}

export function normalizeAllocatedTreeScore(value: unknown): AllocatedTreeScore | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const v = value as Record<string, unknown>;
  const version = normalizeRouteScoreVersion(v.scoreVersion);
  if (!version || typeof v.score !== "number" || !Number.isFinite(v.score)
    || typeof v.pointCost !== "number" || !Number.isSafeInteger(v.pointCost) || v.pointCost < 0
    || typeof v.contextKey !== "string" || !v.contextKey.trim()) return undefined;
  return { score: v.score, pointCost: v.pointCost, contextKey: v.contextKey, scoreVersion: version };
}
