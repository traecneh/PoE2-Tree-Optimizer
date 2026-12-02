import { describe, expect, it } from "vitest";
import { allocatedTreeScoreContextKey, currentAllocatedTreeScore, normalizeAllocatedTreeScore, scoreAllocatedTree, type AllocatedTreeScoreInputs } from "./allocatedTreeScore";
import { optimizerTreeFingerprint } from "./buildGoalsValidation";
import { currentPassiveScoringVersion } from "./optimizedRouteChoice";
import { treeEdgeKey } from "./pathAllocation";
import type { TreeGraph, TreeNode } from "./types";

function input(): AllocatedTreeScoreInputs {
  const node = (id: string, stats: string[], flags: TreeNode["flags"]): TreeNode => ({ id, stats, flags, position: { x: 0, y: 0 } });
  const graph: TreeGraph = { schemaVersion: 1, gameVersion: "score-fixture", extractedAt: "fixture",
    source: { kind: "fixture", path: "independent whole-tree fixtures" },
    nodes: { start: node("start", [], { classStart: true }), flat: node("flat", ["+10 to Strength"], { small: true, attribute: true }),
      percent: node("percent", ["7% increased Attributes"], { notable: true }),
      weapon: node("weapon", ["+1000 to Strength"], { small: true }),
      shield: node("shield", ["12% increased maximum Energy Shield"], { small: true }),
      "30115": { ...node("30115", ["50% increased effect of Small Passive Skills", "1000% increased maximum Energy Shield"], { ascendancy: true, notable: true }),
        ascendancy: { id: "Warrior1", name: "Titan", className: "Warrior", disabled: false } },
    }, groups: {}, edges: [{ from: "start", to: "flat" }, { from: "flat", to: "percent" }, { from: "flat", to: "weapon" }, { from: "flat", to: "shield" }],
    classStarts: { warrior: "start" }, bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1 } };
  return { graph, nodeIds: ["start", "flat", "percent"], edgeKeys: [treeEdgeKey("start", "flat"), treeEdgeKey("flat", "percent")], rootNodeId: "start",
    reservedNodeIds: ["weapon"], settings: { mode: "weighted", extraPointBudget: 0, preferences: [{ id: "attributes", weight: 3 }] },
    attributeBaseline: { strength: 100 }, scoreVersion: { treeVersion: graph.gameVersion, treeFingerprint: optimizerTreeFingerprint(graph), scoringVersion: currentPassiveScoringVersion } };
}

describe("committed tree score", () => {
  it("scores the whole main tree once and rewards only attribute gains above Base/gear", () => {
    const request = input();
    request.nodeIds.push("flat");
    request.edgeKeys.push(request.edgeKeys[0]);
    const before = JSON.stringify(request);
    const result = scoreAllocatedTree(request);
    expect(result.status).toBe("success");
    if (result.status !== "success") throw Error(result.message);
    expect(result.score.score).toBeCloseTo(10.62); // (110 * 1.07 - 100) / 5 * priority 3.
    expect(result.score.pointCost).toBe(2);
    expect(JSON.stringify(request)).toBe(before);
    expect(currentAllocatedTreeScore(result.score, request)).toBe(result.score);
    const withoutGear = scoreAllocatedTree({ ...request, attributeBaseline: undefined });
    expect(withoutGear.status === "success" && withoutGear.score.score).toBeCloseTo(6.42);
  });

  it("uses allocated Hulking Form without scoring the ascendancy or weapon branch itself", () => {
    const request = input();
    request.nodeIds = ["start", "flat", "shield"];
    request.edgeKeys = [treeEdgeKey("start", "flat"), treeEdgeKey("flat", "shield")];
    request.settings.preferences = [{ id: "energyShield", weight: 2 }];
    request.selectedAscendancyId = "Warrior1";
    const ordinary = scoreAllocatedTree(request);
    const boosted = scoreAllocatedTree({ ...request, allocatedAscendancyNodeIds: ["30115"] });
    expect(ordinary.status === "success" && ordinary.score.score).toBe(2);
    expect(boosted.status === "success" && boosted.score.score).toBe(3); // 18% / 12 * priority 2.
    expect(boosted.status === "success" && boosted.score.pointCost).toBe(2);
  });

  it.each(["base/gear", "preferences", "focus", "supports", "source", "ascendancy", "allocation", "edges", "data", "version"])("hides a score after %s changes", change => {
    const request = input();
    const result = scoreAllocatedTree(request);
    if (result.status !== "success") throw Error(result.message);
    const next = structuredClone(request);
    if (change === "base/gear") next.attributeBaseline = { strength: 200 };
    if (change === "preferences") next.settings.preferences[0].weight = 1;
    if (change === "focus") next.settings.focusSkillId = "fireball";
    if (change === "supports") { next.settings.focusSkillId = "fireball"; next.settings.supportGemIds = ["controlled-destruction"]; }
    if (change === "source") { next.settings.focusSkillId = "spell-totem"; next.settings.socketedProxySkillId = "fireball"; }
    if (change === "ascendancy") { next.selectedAscendancyId = "Warrior1"; next.allocatedAscendancyNodeIds = ["30115"]; }
    if (change === "allocation") next.nodeIds.pop();
    if (change === "edges") next.edgeKeys.pop();
    if (change === "data") next.scoreVersion.treeFingerprint = "tree-v1-corrected";
    if (change === "version") next.scoreVersion.scoringVersion += 1;
    expect(currentAllocatedTreeScore(result.score, next)).toBeUndefined();
  });

  it("ignores node order, duplicates and route budgets when checking a tree score", () => {
    const request = input();
    const result = scoreAllocatedTree(request);
    if (result.status !== "success") throw Error(result.message);
    const next = { ...request, nodeIds: ["percent", "flat", "start", "flat"], edgeKeys: [...request.edgeKeys].reverse(),
      settings: { ...request.settings, extraPointBudget: 12, pointBudgetMode: "all-available" as const } };
    expect(allocatedTreeScoreContextKey(next)).toBe(allocatedTreeScoreContextKey(request));
    expect(currentAllocatedTreeScore(result.score, next)).toBe(result.score);
  });

  it.each(["unknown", "disconnected", "reserved", "ascendancy", "missing source", "shortest", "no preferences", "stale tree"])("rejects %s input without changing it", problem => {
    const request = input();
    if (problem === "unknown") request.nodeIds.push("missing");
    if (problem === "disconnected") request.edgeKeys = [];
    if (problem === "reserved") request.nodeIds.push("weapon");
    if (problem === "ascendancy") request.nodeIds.push("30115");
    if (problem === "missing source") request.settings.focusSkillId = "mortar-cannon";
    if (problem === "shortest") request.settings.mode = "shortest";
    if (problem === "no preferences") request.settings.preferences = [];
    if (problem === "stale tree") request.scoreVersion.treeFingerprint = "tree-v1-stale";
    const before = JSON.stringify(request);
    expect(scoreAllocatedTree(request).status).toBe("error");
    expect(JSON.stringify(request)).toBe(before);
  });

  it("keeps penalties signed and validates persisted metadata", () => {
    const request = input();
    request.graph.nodes.percent.stats = ["20% reduced Attributes"];
    request.scoreVersion.treeFingerprint = optimizerTreeFingerprint(request.graph);
    const result = scoreAllocatedTree(request);
    if (result.status !== "success") throw Error(result.message);
    expect(result.score.score).toBeCloseTo(-7.2); // (110 * .8 - 100) * .6.
    const normalized = normalizeAllocatedTreeScore(JSON.parse(JSON.stringify(result.score)));
    expect(normalized).toEqual(result.score);
    expect(normalized?.scoreVersion).not.toBe(result.score.scoreVersion);
    for (const invalid of [null, [], { ...result.score, score: Infinity }, { ...result.score, pointCost: -1 },
      { ...result.score, contextKey: "" }, { ...result.score, scoreVersion: undefined }]) expect(normalizeAllocatedTreeScore(invalid)).toBeUndefined();
  });
});
