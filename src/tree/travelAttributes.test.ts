import { describe, expect, it } from "vitest";
import { applyTravelAttributes, isTravelAttributeNode, normalizeTravelAttributes } from "./travelAttributes";
import { optimizeBuildGoals } from "./buildGoalsOptimizer";
import { optimizeWeightedBuildGoals, runOptimizerRequest } from "./weightedBuildGoalsOptimizer";
import { createBuildGoalsValidation, optimizerTreeFingerprint } from "./buildGoalsValidation";
import { treeEdgeKey } from "./pathAllocation";
import { buildSummary } from "./buildSummary";
import { effectivePreferenceNode } from "./passiveTreeEffects";
import type { TreeGraph, TreeNode } from "./types";

function fixture(): TreeGraph {
  const node = (id: string, stats: string[], flags: TreeNode["flags"] = {}): TreeNode => ({ id, name: id, stats, flags, position: { x: 0, y: 0 } });
  return { schemaVersion: 1, gameVersion: "fixture", extractedAt: "fixture", source: { kind: "fixture", path: "independent travel assignments" },
    nodes: Object.fromEntries([
      node("start", [], { classStart: true }), node("travel", ["+5 to any Attribute"], { attribute: true, small: true }),
      node("second", ["+5 to any Attribute"], { attribute: true, small: true }),
      node("fixed", ["+5 to Strength"], { small: true }),
      node("percent", ["100% increased Strength"], { notable: true }), node("flat", ["+3 to any Attribute"], { small: true }), node("goal", []),
    ].map(n => [n.id, n])), edges: [["start", "travel"], ["travel", "percent"], ["percent", "goal"], ["travel", "flat"], ["flat", "goal"]]
      .map(([from, to]) => ({ from, to })), groups: {}, classStarts: { warrior: "start" }, bounds: { minX: 0, minY: 0, maxX: 1, maxY: 1 } };
}

describe("travel attribute assignments", () => {
  it("keeps older builds and unassigned defaults unchanged", () => {
    const g = fixture();
    expect(normalizeTravelAttributes(undefined)).toBeUndefined();
    expect(normalizeTravelAttributes({ defaultAttribute: "unassigned", nodeOverrides: {} })).toBeUndefined();
    expect(applyTravelAttributes(g, undefined)).toBe(g);
    expect(applyTravelAttributes(g, { nodeOverrides: { travel: "unassigned" } })).toBe(g);
  });

  it("applies defaults and explicit overrides without touching the extracted graph or topology", () => {
    const g = fixture();
    const assigned = applyTravelAttributes(g, { defaultAttribute: "strength", nodeOverrides: { second: "dexterity" } });
    expect(assigned.nodes.travel.stats).toEqual(["+5 to Strength"]);
    expect(assigned.nodes.travel.name).toBe("Strength");
    expect(assigned.nodes.second.stats).toEqual(["+5 to Dexterity"]);
    expect(g.nodes.travel.stats).toEqual(["+5 to any Attribute"]);
    expect(assigned.nodes.fixed).toBe(g.nodes.fixed);
    expect(assigned.nodes.travel.flags).toBe(g.nodes.travel.flags);
    expect(assigned.edges).toBe(g.edges);
    expect(assigned.groups).toBe(g.groups);
    expect(assigned.bounds).toBe(g.bounds);
    expect(effectivePreferenceNode(assigned.nodes.travel, true, {})).toBe(assigned.nodes.travel);
  });

  it("preserves a deliberately unassigned override when the default changes", () => {
    const g = fixture();
    const nodeOverrides = { travel: "unassigned" as const };
    expect(applyTravelAttributes(g, { defaultAttribute: "strength", nodeOverrides }).nodes.travel).toBe(g.nodes.travel);
    expect(applyTravelAttributes(g, { defaultAttribute: "intelligence", nodeOverrides }).nodes.travel).toBe(g.nodes.travel);
    expect(applyTravelAttributes(g, { defaultAttribute: "intelligence", nodeOverrides }).nodes.second.stats).toEqual(["+5 to Intelligence"]);
  });

  it("filters malformed, unknown and non-travel overrides without mutating stored choices", () => {
    const g = fixture();
    const input = JSON.parse('{"defaultAttribute":"strength","nodeOverrides":{"travel":"dexterity","missing":"strength","fixed":"intelligence","goal":"strength","bad":"life","__proto__":"strength"}}');
    expect(normalizeTravelAttributes(input, g)).toEqual({ defaultAttribute: "strength", nodeOverrides: { travel: "dexterity" } });
    expect(input.nodeOverrides.missing).toBe("strength");
    expect(normalizeTravelAttributes({ defaultAttribute: "bad", nodeOverrides: [] }, g)).toBeUndefined();
    expect(normalizeTravelAttributes({ nodeOverrides: { travel: 1 } }, g)).toBeUndefined();
    expect({}).not.toHaveProperty("strength");
  });

  it.each(["notable", "ascendancy", "classStart", "keystone", "jewelSocket", "mastery"] as const)
    ("does not overwrite a %s node even with a bad attribute flag", flag => {
      const n = { ...fixture().nodes.travel, flags: { attribute: true, [flag]: true } };
      expect(isTravelAttributeNode(n)).toBe(false);
    });

  it("keeps fixed, compound and unrelated stats out of travel assignment", () => {
    const g = fixture();
    expect(isTravelAttributeNode(g.nodes.fixed)).toBe(false);
    expect(isTravelAttributeNode({ ...g.nodes.travel, stats: ["+5 to all Attributes"] })).toBe(false);
    expect(isTravelAttributeNode({ ...g.nodes.travel, stats: ["+5 to any Attribute", "10% increased Damage"] })).toBe(false);
    expect(applyTravelAttributes(g, { defaultAttribute: "dexterity" }).nodes.fixed.stats).toEqual(["+5 to Strength"]);
  });

  it("lets explicit Strength change weighted route ranking while Shortest and point costs stay unchanged", () => {
    const g = fixture();
    const assigned = applyTravelAttributes(g, { defaultAttribute: "strength" });
    const request = { graph: g, mode: "weighted" as const, baseNodeIds: ["start", "travel"], baseEdgeKeys: [treeEdgeKey("start", "travel")],
      goalNodeIds: ["goal"], extraPointBudget: 0, preferences: [{ id: "attributes" as const, weight: 3 }] };
    const options = { maxIterations: 36, noImprovementMs: 60_000 };
    const original = optimizeWeightedBuildGoals(request, undefined, options);
    const explicit = optimizeWeightedBuildGoals({ ...request, graph: assigned }, undefined, options);
    expect(original.addedNodeIds).toContain("flat");
    expect(original.weighted?.score).toBeCloseTo(1.8);
    expect(explicit.addedNodeIds).toContain("percent");
    expect(explicit.weighted?.score).toBe(3);
    expect(explicit.pointCost).toBe(original.pointCost);
    expect(explicit.pointCost).toBe(2);
    const override = optimizeWeightedBuildGoals({ ...request, graph: applyTravelAttributes(g, { defaultAttribute: "strength", nodeOverrides: { travel: "intelligence" } }) }, undefined, options);
    expect(override.addedNodeIds).toContain("flat");
    const shortest = { ...request, mode: "shortest" as const };
    expect(runOptimizerRequest({ ...shortest, graph: assigned }).totalNodeIds).toEqual(optimizeBuildGoals(shortest).totalNodeIds);
    expect(runOptimizerRequest({ ...shortest, graph: assigned }).pointCost).toBe(optimizeBuildGoals(shortest).pointCost);
  });

  it("invalidates results from different assignment snapshots", () => {
    const g = fixture();
    const request = { graph: g, mode: "shortest" as const, rootNodeId: "start", baseNodeIds: ["start"], baseEdgeKeys: [], goalNodeIds: ["goal"], treeFingerprint: optimizerTreeFingerprint(g) };
    const old = runOptimizerRequest(request);
    const assigned = applyTravelAttributes(g, { defaultAttribute: "strength" });
    expect(createBuildGoalsValidation({ ...request, graph: assigned, treeFingerprint: optimizerTreeFingerprint(assigned) }).validateResult(old)
      .some(issue => issue.code === "stale-result")).toBe(true);
  });

  it("shows assigned effects in the summary without adding or counting any nodes twice", () => {
    const assigned = applyTravelAttributes(fixture(), { defaultAttribute: "strength", nodeOverrides: { second: "dexterity" } });
    const summary = buildSummary(assigned, ["start", "travel", "second", "travel"]);
    expect(JSON.stringify(summary)).toContain("+5 to Strength");
    expect(JSON.stringify(summary)).toContain("+5 to Dexterity");
    expect(JSON.stringify(summary)).not.toContain("+5 to any Attribute");
  });
});
