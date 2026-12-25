import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { createUpgradeSession, type RankingReply } from "./upgradeSession";
import { edgeKeysFromNodePath, importedJewelAllocation } from "../app/allocationPlan";
import { scoreAllocatedTree, type AllocatedTreeScoreInputs } from "./allocatedTreeScore";
import { optimizeBuildGoals } from "./buildGoalsOptimizer";
import { optimizerTreeFingerprint } from "./buildGoalsValidation";
import { currentPassiveScoringVersion } from "./optimizedRouteChoice";
import { treeEdgeKey } from "./pathAllocation";
import { rankUpgrades, remainingPoints, upgradesWithinBudget, type Upgrade } from "./recommendedUpgrades";
import type { TreeGraph, TreeNode } from "./types";

const bundled = JSON.parse(readFileSync(new URL("../../data/tree-graph.json", import.meta.url), "utf8")) as TreeGraph;
const { RANGER, WITCH, MARAUDER } = bundled.classStarts;

function setup(graph: TreeGraph, root = "start"): AllocatedTreeScoreInputs {
  return {
    graph, rootNodeId: root, nodeIds: [root], edgeKeys: [],
    settings: { mode: "weighted", preferences: [{ id: "evasion", weight: 1 }], extraPointBudget: 0 },
    scoreVersion: { treeVersion: graph.gameVersion, treeFingerprint: optimizerTreeFingerprint(graph), scoringVersion: currentPassiveScoringVersion },
  };
}

function fixture() {
  const node = (id: string, stats: string[], flags: TreeNode["flags"] = { small: true }): TreeNode =>
    ({ id, stats, flags, position: { x: 0, y: 0 } });
  const graph: TreeGraph = {
    schemaVersion: 1, gameVersion: "test", extractedAt: "test", source: { kind: "fixture", path: "upgrades" },
    bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1 }, groups: {}, classStarts: { RANGER: "start", WITCH: "other" },
    nodes: {
      start: node("start", [], { classStart: true }), other: node("other", [], { classStart: true }),
      a: node("a", ["+10 to Strength"]), b: node("b", ["12% increased Evasion Rating", "+20 to Strength"]),
      end: node("end", ["36% increased Evasion Rating", "10% increased Attributes"]),
      travel: node("travel", []), reserved: node("reserved", ["96% increased Evasion Rating"]),
      distant: node("distant", ["120% increased Evasion Rating"]),
    },
    edges: [["start", "a"], ["start", "b"], ["a", "end"], ["b", "end"], ["end", "travel"],
      ["start", "reserved"], ["reserved", "distant"], ["start", "other"], ["other", "distant"]]
      .map(([from, to]) => ({ from, to })),
  };
  return { ...setup(graph), reservedNodeIds: ["reserved"] };
}

function committed(input: AllocatedTreeScoreInputs, row: Upgrade) {
  return { ...input, nodeIds: [...input.nodeIds, ...row.path.slice(1)], edgeKeys: [...input.edgeKeys, ...edgeKeysFromNodePath(row.path)] };
}

function score(input: AllocatedTreeScoreInputs) {
  const result = scoreAllocatedTree(input);
  if (result.status === "error") throw new Error(result.message);
  return result.score.score;
}

describe("recommended upgrades", () => {
  it("returns the exact nearby rankings first, keeps the graph and supersedes stale background work", () => {
    const input = setup(bundled, RANGER);
    const { graph, ...build } = input;
    const replies: RankingReply[] = [];
    const rank = createUpgradeSession(reply => replies.push(reply));
    const options = { input: build, mainLimit: 123, budget: 5 };
    const full = rankUpgrades({ input, mainLimit: 123 });
    vi.useFakeTimers();
    try {
      rank({ id: 1, ...options, graph });
      expect(replies).toEqual([{ id: 1, through: 15, result: { upgrades: upgradesWithinBudget(full.upgrades, 15) } }]);
      vi.runAllTimers();
      expect(replies[1]).toEqual({ id: 1, through: Infinity, result: full });
      rank({ id: 2, ...options });
      const settings: typeof input.settings = { ...input.settings, preferences: [{ id: "attributes", weight: 3 }] };
      rank({ id: 3, ...options, budget: 20, input: { ...build, settings } });
      vi.runAllTimers();
      const revised = rankUpgrades({ input: { ...input, settings }, mainLimit: 123 });
      expect(replies.slice(2).map(r => r.id)).toEqual([2, 3, 3]);
      expect(replies[3].result.upgrades).toEqual(upgradesWithinBudget(revised.upgrades, 20));
      expect(replies[4].result).toEqual(revised);
      rank({ id: 4, ...options, graph: { ...graph, gameVersion: "different" } });
      expect(replies[5].result.error).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("includes travel gain on the better equal-length path, skipping neutral tails and blocked shortcuts", () => {
    const input = fixture();
    const before = structuredClone(input);
    const { upgrades } = rankUpgrades({ input, mainLimit: 123 });
    expect(upgrades.map(row => row.id)).toEqual(["end", "b"]);
    expect(upgrades[0]).toEqual({ id: "end", path: ["start", "b", "end"], cost: 2, gain: 4, nodeGain: 3, perPoint: 2 });
    expect(upgradesWithinBudget(upgrades, 1).map(row => row.id)).toEqual(["b"]);
    expect(input).toEqual(before);
  });

  it("uses each paid connection, never recharges it, and respects the remaining Main cap", () => {
    const input = fixture();
    input.nodeIds.push("b");
    input.edgeKeys.push(treeEdgeKey("start", "b"));
    expect(rankUpgrades({ input, mainLimit: 1 }).upgrades).toHaveLength(0);
    const { upgrades } = rankUpgrades({ input, mainLimit: 2 });
    expect(upgrades).toEqual([{ id: "end", path: ["b", "end"], cost: 1, gain: 3, nodeGain: 3, perPoint: 3 }]);
    expect(score(committed(input, upgrades[0])) - score(input)).toBe(upgrades[0].gain);
  });

  it("matches refreshed Tree score with gear, weighted percentages and flat attributes", () => {
    const input = fixture();
    input.settings.preferences = [{ id: "attributes", weight: 3 }];
    input.attributeBaseline = { strength: 100 };
    const { upgrades } = rankUpgrades({ input, mainLimit: 123 });
    const target = upgrades.find(row => row.id === "end")!;
    expect(target.path).toEqual(["start", "b", "end"]);
    expect(target.gain).toBeCloseTo(19.2);
    for (const row of upgrades) expect(row.gain).toBeCloseTo(score(committed(input, row)) - score(input));
  });

  it("refuses to recommend from a disconnected allocation or a missing focus", () => {
    const input = fixture();
    input.nodeIds.push("end");
    expect(rankUpgrades({ input, mainLimit: 123 }).error).toMatch(/connected/);
    input.settings.preferences = [];
    expect(rankUpgrades({ input, mainLimit: 123 }).error).toMatch(/Build Focus/);
  });

  it("reranks the real Ranger tree after Catlike Agility and changes the order with the radius", () => {
    const input = setup(bundled, RANGER);
    const { upgrades } = rankUpgrades({ input, mainLimit: 123 });
    const five = upgradesWithinBudget(upgrades, 5);
    expect(five[0]).toMatchObject({ id: "35987", cost: 5 });
    const [cat] = upgradesWithinBudget(upgrades, 15);
    expect(cat).toMatchObject({ id: "20831", cost: 7 });
    const next = committed(input, cat);
    expect(score(next)).toBeCloseTo(cat.gain);
    const again = rankUpgrades({ input: next, mainLimit: 123 });
    expect(again.upgrades[0]).toMatchObject({ id: "48585", cost: 1 });
    expect(again.upgrades.some(row => next.nodeIds.includes(row.id))).toBe(false);
  });

  it("uses a powered jewel and Path Seeker alongside Ranger without charging for any start", () => {
    const path = optimizeBuildGoals({ graph: bundled, baseNodeIds: [RANGER], baseEdgeKeys: [], mode: "shortest", goalNodeIds: ["60735"] });
    const plan = importedJewelAllocation(bundled, RANGER, MARAUDER, path.orderedNodeIds, { socketId: "60735", classId: "WITCH" })!;
    const input = { ...setup(bundled, RANGER), selectedAscendancyId: "Ranger3", allocatedAscendancyNodeIds: ["12183", "16433", "57253"],
      nodeIds: plan.committedNodePath, edgeKeys: plan.committedEdgeKeys, splitPersonality: plan.splitPersonality };
    input.settings.preferences = [{ id: "energyShield", weight: 1 }, { id: "armour", weight: 1 }, { id: "evasion", weight: 1 }];
    const request = { input, mainLimit: 128 };
    expect(remainingPoints(request)).toBeGreaterThan(123 - (input.nodeIds.length - 3));
    const { upgrades } = rankUpgrades(request);
    const energy = upgrades.find(row => row.id === "2254")!;
    expect(energy.cost).toBe(5);
    expect(energy.path[0]).toBe(WITCH);
    expect(upgrades.some(row => row.path[0] === MARAUDER)).toBe(true);
    expect(score(committed(input, energy)) - score(input)).toBeCloseTo(energy.gain);
  });
});
