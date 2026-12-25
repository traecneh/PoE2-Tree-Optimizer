import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compareSplitPersonality, validateSplitRoute } from "./splitPersonalityOptimizer";
import type { BuildGoalsOptimizeRequest } from "./buildGoalsOptimizer";
import type { TreeGraph } from "./types";

const graph: TreeGraph = JSON.parse(readFileSync(new URL("../../data/tree-graph.json", import.meta.url), "utf8"));
const ranger = graph.classStarts.RANGER;
const base: BuildGoalsOptimizeRequest = {
  graph, mode: "shortest", baseNodeIds: [ranger], baseEdgeKeys: [], rootNodeId: ranger, goalNodeIds: ["35987", "2254"],
};

describe("Split Personality comparison", () => {
  it.each([["2254", "WITCH"], ["5710", "MARAUDER"]])("chooses a roll for goal %s and pays for travel", (goal, classId) => {
    const request = { ...base, goalNodeIds: ["35987", goal], totalPointLimit: 18 };
    const result = compareSplitPersonality(request);
    expect(result).toMatchObject({ exact: true, baseline: 24, limit: 18, rollCount: 5,
      route: { points: 18, jewel: { socketId: "60735", classId } } });
    expect(validateSplitRoute(request, result.route!, false)).toBeUndefined();
    expect(request.baseNodeIds).toEqual([ranger]);
    expect(validateSplitRoute({ ...request, totalPointLimit: 17 }, result.route!, false)).toMatch(/limit/);
  });

  it("finds no savings for nearby goals or an already unlocked start", () => {
    const nearby = compareSplitPersonality({ ...base, goalNodeIds: ["35987"] });
    expect(nearby.baseline).toBe(5);
    expect(nearby.route!.points).toBeGreaterThan(5);
    const pathfinder = compareSplitPersonality({ ...base, visibility: {
      selectedAscendancyId: "Ranger3", allocatedAscendancyNodeIds: ["12183", "16433", "12795"],
    } });
    expect(pathfinder).toMatchObject({ baseline: 10, limit: 128, rollCount: 4 });
    expect(pathfinder.route!.jewel.classId).not.toBe("WITCH");
  });

  it("charges for a socket only once and respects fixed passives or a requested replan", () => {
    const original = compareSplitPersonality({ ...base, goalNodeIds: [...base.goalNodeIds, "60735"] });
    expect(original.route!.points).toBe(18);
    const existing = { ...base, baseNodeIds: original.route!.nodeIds, baseEdgeKeys: original.route!.edges,
      splitPersonality: original.route!.jewel, goalNodeIds: ["35987"] };
    const kept = compareSplitPersonality(existing);
    expect(kept.route!.nodeIds).toEqual(expect.arrayContaining(existing.baseNodeIds));
    expect(kept.route!.points).toBe(18);
    expect(compareSplitPersonality(existing, true).baseline).toBe(5);
    const excluded = compareSplitPersonality({ ...base, excludedNodeIds: ["60735"] });
    expect(excluded.route?.nodeIds).not.toContain("60735");
  });

  it("validates a larger estimated route with an independent socket connection", () => {
    const request = { ...base, goalNodeIds: [...base.goalNodeIds, "60735", "5710", "48198", "6898", "56910", "28992", "10053"] };
    const { exact, route } = compareSplitPersonality(request);
    expect(exact).toBe(false);
    expect(validateSplitRoute(request, route!, false)).toBeUndefined();
  });

  it("matches exhaustive allocation on a small graph with shared travel and multiple branches", () => {
    const links = ["Ra", "ab", "bc", "cd", "de", "ef", "fg", "gh", "bd", "Wg", "We", "Mh", "Mc"];
    const ids = [..."abcdefgh"];
    const tiny: TreeGraph = { ...graph, classStarts: { RANGER: "R", WITCH: "W", MARAUDER: "M" },
      nodes: Object.fromEntries([..."RWM", ...ids].map(id => [id, {
        id, stats: [], position: { x: 0, y: 0 }, flags: { classStart: "RWM".includes(id), jewelSocket: "bf".includes(id) },
      }])), edges: links.map(([from, to]) => ({ from, to })) };
    for (const targets of ["a", "g", "ce", "eg", "cgh", "befh", "abcdegh"]) {
      const request = { ...base, graph: tiny, rootNodeId: "R", baseNodeIds: ["R"], goalNodeIds: [...targets] };
      const result = compareSplitPersonality(request);
      let baseline = Infinity, best = Infinity;
      for (let mask = 0; mask < 256; mask++) {
        const paid = ids.filter((_, i) => mask & (1 << i));
        if (![...targets].every(id => paid.includes(id))) continue;
        const connected = (starts: string[]) => {
          const reached = new Set(starts);
          for (const id of reached) for (const link of links) {
            const next = link[0] === id ? link[1] : link[1] === id ? link[0] : "";
            if (paid.includes(next)) reached.add(next);
          }
          return reached;
        };
        const primary = connected(["R"]);
        if (paid.every(id => primary.has(id))) baseline = Math.min(baseline, paid.length);
        if (!primary.has("b") && !primary.has("f")) continue;
        for (const roll of ["W", "M"]) {
          const all = connected(["R", roll]);
          if (paid.every(id => all.has(id))) best = Math.min(best, paid.length);
        }
      }
      expect(result.baseline).toBe(baseline);
      expect(result.route!.points).toBe(best);
      expect(validateSplitRoute(request, result.route!, false)).toBeUndefined();
    }
  });
});
