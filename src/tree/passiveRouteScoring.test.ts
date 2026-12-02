import { describe, expect, it } from "vitest";
import { parseAttributeStat } from "./attributePassives";
import { createPassiveRouteScoring } from "./passiveRouteScoring";
import { effectivePreferenceNode } from "./passiveTreeEffects";
import { passivePreferenceValues, type PassiveOptimizationSettings } from "./passivePreferences";
import { optimizeWeightedBuildGoals, runOptimizerRequest } from "./weightedBuildGoalsOptimizer";
import { optimizeBuildGoals } from "./buildGoalsOptimizer";
import { createBuildGoalsValidation } from "./buildGoalsValidation";
import { treeEdgeKey } from "./pathAllocation";
import type { TreeGraph, TreeNode } from "./types";
import type { AttributeBaseline } from "./attributeTargets";

const node = (id: string, ...stats: string[]): TreeNode => ({ id, stats, position: { x: 0, y: 0 }, flags: { small: true } });
function graph(nodes: TreeNode[], edges: string[][] = []): TreeGraph {
  return { schemaVersion: 1, gameVersion: "fixture", extractedAt: "fixture", source: { kind: "fixture", path: "independent interaction fixtures" },
    nodes: Object.fromEntries([node("start"), ...nodes].map(n => [n.id, n])), edges: edges.map(([from, to]) => ({ from, to })),
    groups: {}, classStarts: { warrior: "start" }, bounds: { minX: 0, minY: 0, maxX: 1, maxY: 1 } };
}
const settings: PassiveOptimizationSettings = { mode: "weighted", preferences: [{ id: "attributes", weight: 3 }], extraPointBudget: 1 };
const visibility = { selectedAscendancyId: "Warrior1", allocatedAscendancyNodeIds: ["30115"] };
const hulking: TreeNode = { ...node("30115", "50% increased effect of Small Passive Skills"), name: "Hulking Form",
  flags: { notable: true, ascendancy: true }, ascendancy: { id: "Warrior1", name: "Titan", className: "Warrior", disabled: false } };
const options = { maxIterations: 36, noImprovementMs: 60_000 };
function scorer(g: TreeGraph, baseIds = ["start"], asc?: typeof visibility, attributeBaseline?: AttributeBaseline) {
  const ids = Object.keys(g.nodes), indexes = (values: string[]) => new Set(values.map(id => ids.indexOf(id)));
  const scoring = createPassiveRouteScoring({ graph: g, baseNodeIds: baseIds, baseEdgeKeys: [], goalNodeIds: [], mode: "weighted", visibility: asc, attributeBaseline },
    ids, indexes(baseIds), ids.map(id => !!g.nodes[id].flags.ascendancy), settings);
  return { ...scoring, ids, indexes, score: (values: string[]) => scoring.state(indexes([...baseIds, ...values])).score };
}

describe("reviewed route interactions", () => {
  it("values only attribute gains above the external baseline plus existing tree, without rewarding that baseline again", () => {
    const g = graph([node("base", "+10 to Strength"), node("percent", "7% increased Attributes"), node("flat", "+5 to Strength")]);
    const s = scorer(g, ["start", "base"], undefined, { strength: 100, dexterity: 50, intelligence: 25 });
    expect(s.score([])).toBe(0);
    expect(s.score(["percent"])).toBeCloseTo(7.77); // 185 * .07 / 5 * priority 3.
    expect(s.score(["flat"])).toBe(3);
    expect(s.score(["percent", "flat", "percent"])).toBeCloseTo(10.98); // (190 * 1.07 - 185) * .6.
    const full = s.indexes(["start", "base", "percent", "flat"]);
    expect(s.contributions(full)[0].score).toBeCloseTo(10.98);
    expect(s.gain(s.state(s.indexes(["start", "base"])), [s.ids.indexOf("percent"), s.ids.indexOf("flat")])).toBeCloseTo(10.98);
    expect(s.marginals(full)[s.ids.indexOf("percent")]).toBeCloseTo(7.98);
  });

  it("keeps baseline types distinct from unassigned travel and applies signed/multiplicative changes", () => {
    const g = graph([node("travel", "+5 to any Attribute"), node("str", "100% increased Strength"), node("all", "10% increased Attributes"), node("less", "20% less Attributes")]);
    const s = scorer(g, ["start"], undefined, { intelligence: 100 });
    expect(s.score(["str"])).toBe(0);
    expect(s.score(["travel", "str"])).toBe(3);
    expect(s.score(["all"])).toBeCloseTo(6);
    expect(s.score(["less"])).toBeCloseTo(-12);
    expect(s.score(["all", "less"])).toBeCloseTo(-7.2);
  });

  it("does not boost base/gear through Hulking Form or inherent-benefit conversions", () => {
    const g = graph([hulking, node("flat", "+5 to Strength"), { ...node("percent", "7% increased Attributes"), flags: { notable: true } }, node("inherent", "Inherent bonuses gained from Attributes are doubled")]);
    const s = scorer(g, ["start"], visibility, { strength: 100 });
    expect(s.score([])).toBe(0);
    expect(s.score(["flat", "percent", "inherent"])).toBeCloseTo(8.694); // (107 * 1.07 - 100) * .6.
  });

  it("lets the baseline change a weighted winner at the same cost while leaving Shortest unchanged", () => {
    const g = graph([node("percent", "7% increased Strength"), node("flat", "+5 to Strength"), node("goal")],
      [["start", "percent"], ["percent", "goal"], ["start", "flat"], ["flat", "goal"]]);
    const request = { graph: g, ...settings, baseNodeIds: ["start"], baseEdgeKeys: [], goalNodeIds: ["goal"], extraPointBudget: 0 };
    const noBaseline = optimizeWeightedBuildGoals(request, undefined, options);
    const withBaseline = optimizeWeightedBuildGoals({ ...request, attributeBaseline: { strength: 100 } }, undefined, options);
    expect(noBaseline.addedNodeIds).toContain("flat");
    expect(withBaseline.addedNodeIds).toContain("percent");
    expect(withBaseline.pointCost).toBe(noBaseline.pointCost);
    expect(withBaseline.weighted?.score).toBeCloseTo(4.2);
    expect(withBaseline.routeCandidates?.every(route => route.weighted?.attributeBaseline?.strength === 100)).toBe(true);
    const shortest = { ...request, mode: "shortest" as const };
    expect(optimizeBuildGoals({ ...shortest, attributeBaseline: { strength: 100 } })).toEqual(optimizeBuildGoals(shortest));
    const es = { ...request, preferences: [{ id: "energyShield" as const, weight: 3 }] };
    expect(optimizeWeightedBuildGoals({ ...es, attributeBaseline: { strength: 100 } }, undefined, options).weighted?.score)
      .toBe(optimizeWeightedBuildGoals(es, undefined, options).weighted?.score);
  });

  it("values percentage increases against the whole base-plus-candidate, without re-rewarding the base", () => {
    const g = graph([node("base", "+100 to Strength"), node("percent", "7% increased Attributes"), node("flat", "+5 to any Attribute")]);
    const s = scorer(g, ["start", "base"]);
    expect(s.score([])).toBe(0);
    expect(s.score(["percent"])).toBeCloseTo(4.2); // 7 additional modeled attributes / 5 * priority 3.
    expect(s.score(["percent", "flat"])).toBeCloseTo(7.41); // 105 * 1.07 - 100 = 12.35.
    expect(s.score(["percent", "flat", "percent"])).toBeCloseTo(7.41);
    expect(s.contributions(s.indexes(["start", "base", "percent", "flat"]))).toEqual([{ id: "attributes", label: "Attributes", score: expect.closeTo(7.41), nodeCount: 2 }]);
    expect(passivePreferenceValues(g.nodes.percent)).toEqual({}); // Not seven flat attributes.
  });

  it("stacks increases additively, more/less multiplicatively and applies signed penalties", () => {
    const s = scorer(graph([node("flat", "+100 to Strength"), node("a", "10% increased Attributes"), node("b", "20% increased Strength"),
      node("reduced", "5% reduced Attributes"), node("less", "20% less Attributes"), node("more", "10% more Strength")]));
    expect(s.score(["flat", "a", "b", "reduced", "less", "more"])).toBeCloseTo(66); // 100 * 1.25 * .8 * 1.1 / 5 * 3.
    const base = scorer(graph([node("flat", "+100 to Strength"), node("penalty", "20% reduced Attributes")]), ["start", "flat"]);
    expect(base.score(["penalty"])).toBe(-12);
  });

  it("does not assign any-attribute travel to Strength, infer gear or double inherent benefits", () => {
    const s = scorer(graph([node("travel", "+5 to any Attribute"), node("strength", "100% increased Strength"), node("all", "100% increased Attributes"),
      node("inherent", "Inherent bonuses gained from Attributes are doubled")]));
    expect(s.score(["strength", "all"])).toBe(0);
    expect(s.score(["travel", "strength", "inherent"])).toBe(3);
    expect(s.score(["travel", "all"])).toBe(6);
    expect(s.score(["travel", "strength", "all", "inherent"])).toBe(6);
  });

  it.each(["10% increased Attributes while stationary", "10% increased Strength per Power Charge", "Minions have 10% increased Attributes",
    "10% increased Attributes\nif you've Hit Recently", "..% increased Attributes", "-10% increased Attributes", "NaN% increased Attributes"])
    ("does not interpret conditional, owned or malformed attribute text: %s", line => expect(parseAttributeStat(line)).toBeUndefined());

  it("refreshes marginal gains and removal losses after a multiplier is added", () => {
    const s = scorer(graph([node("flat", "+100 to Strength"), node("pct", "50% increased Attributes")]));
    const flat = s.ids.indexOf("flat"), pct = s.ids.indexOf("pct");
    expect(s.marginals(s.indexes(["start"]))[pct]).toBe(0);
    expect(s.marginals(s.indexes(["start", "flat"]))[pct]).toBe(30);
    const both = s.marginals(s.indexes(["start", "flat", "pct"]));
    expect(both[flat]).toBe(90);
    expect(both[pct]).toBe(30);
    expect(s.gain(s.state(s.indexes(["start"])), [flat, pct, flat])).toBe(90);
  });

  it("activates Hulking Form only when allocated for the selected Titan, once", () => {
    const g = graph([hulking, node("small", "7% increased maximum Energy Shield")]);
    const run = (v?: typeof visibility) => {
      const ids = Object.keys(g.nodes);
      const s = createPassiveRouteScoring({ graph: g, baseNodeIds: ["start"], baseEdgeKeys: [], goalNodeIds: [], mode: "weighted", visibility: v },
        ids, new Set([ids.indexOf("start")]), ids.map(id => id === "30115"), { ...settings, preferences: [{ id: "energyShield", weight: 3 }] });
      return s.state(new Set([ids.indexOf("start"), ids.indexOf("small")])).score;
    };
    expect(run()).toBe(1.75); // ES uses 12% per normal-priority point.
    expect(run({ ...visibility, allocatedAscendancyNodeIds: [] })).toBe(1.75);
    expect(run({ selectedAscendancyId: "Witch3", allocatedAscendancyNodeIds: ["30115"] })).toBe(1.75);
    expect(run(visibility)).toBe(2.5); // 7 * 1.5 truncates to 10, not 10.5.
    expect(run({ ...visibility, allocatedAscendancyNodeIds: ["30115", "30115"] })).toBe(2.5);
  });

  it("scales each reviewed line before aggregation, including penalties and regeneration precision", () => {
    const n = node("small", "7% increased maximum Energy Shield", "3% reduced maximum Energy Shield", "+5 to Strength",
      "Regenerate 0.1% of maximum Life per second", "7% increased maximum Energy Shield while stationary");
    const effective = effectivePreferenceNode(n, true, {});
    expect(effective.stats).toEqual(["10% increased maximum Energy Shield", "4% reduced maximum Energy Shield", "+7 to Strength",
      "Regenerate 0.15% of maximum Life per second", "7% increased maximum Energy Shield while stationary"]);
    expect(passivePreferenceValues(effective)).toMatchObject({ energyShield: 6, attributes: 7, lifeRegenerationPercent: .15 });
    expect(n.stats[0]).toBe("7% increased maximum Energy Shield");
    expect(effectivePreferenceNode(node("multiple", "6% chance for Spell Skills to fire 2 additional Projectiles"), true, {}).stats)
      .toEqual(["6% chance for Spell Skills to fire 2 additional Projectiles"]);
  });

  it.each(["attribute", "notable", "keystone", "classStart", "mastery", "jewelSocket", "ascendancy"] as const)
    ("does not scale %s nodes with Hulking Form", flag => {
      const n = { ...node("excluded", "+5 to any Attribute", "10% increased maximum Energy Shield"), flags: { small: true, [flag]: true } };
      expect(effectivePreferenceNode(n, true, {})).toBe(n);
    });

  it("chooses an attribute-multiplier route over a weaker flat detour within the same budget", () => {
    const g = graph([node("base", "+100 to Strength"), node("percent", "7% increased Attributes"), node("flat", "+5 to any Attribute"), node("goal")],
      [["start", "base"], ["base", "percent"], ["percent", "goal"], ["base", "flat"], ["flat", "goal"]]);
    const request = { graph: g, ...settings, baseNodeIds: ["start", "base"], baseEdgeKeys: [treeEdgeKey("start", "base")], goalNodeIds: ["goal"], extraPointBudget: 0 };
    const r = optimizeWeightedBuildGoals(request, undefined, options);
    expect(r.status).toBe("success");
    expect(r.pointCost).toBe(2);
    expect(r.addedNodeIds).toContain("percent");
    expect(r.addedNodeIds).not.toContain("flat");
    expect(r.weighted?.score).toBeCloseTo(4.2);
    expect(createBuildGoalsValidation(request).validateResult(r)).toEqual([]);
    const shortest = { ...request, mode: "shortest" as const };
    expect(runOptimizerRequest(shortest)).toMatchObject(optimizeBuildGoals(shortest));
  });

  it("changes the winning small/notable route with allocated Hulking Form without changing point cost", () => {
    const notable = { ...node("notable", "12% increased maximum Energy Shield"), flags: { notable: true } };
    const g = graph([hulking, node("small", "10% increased maximum Energy Shield"), notable, node("goal")],
      [["start", "small"], ["small", "goal"], ["start", "notable"], ["notable", "goal"]]);
    const request = { graph: g, ...settings, preferences: [{ id: "energyShield" as const, weight: 3 }], baseNodeIds: ["start"], baseEdgeKeys: [], goalNodeIds: ["goal"], extraPointBudget: 0 };
    const ordinary = optimizeWeightedBuildGoals(request, undefined, options);
    const titan = optimizeWeightedBuildGoals({ ...request, visibility }, undefined, options);
    expect(ordinary.addedNodeIds).toContain("notable");
    expect(titan.addedNodeIds).toContain("small");
    expect(titan.addedNodeIds).not.toContain("30115");
    expect(titan.pointCost).toBe(ordinary.pointCost);
    expect(titan.pointCost).toBe(2);
    expect(titan.weighted?.score).toBe(3.75);
  });

  it("applies allocated percentage modifiers once, not inherent-benefit conversions or other ascendancies", () => {
    const gemling = { ...node("58591", "20% less Attributes", "Inherent bonuses gained from Attributes are doubled"),
      flags: { ascendancy: true }, ascendancy: { id: "Mercenary3", name: "Gemling Legionnaire", className: "Mercenary", disabled: false } };
    const g = graph([gemling, node("flat", "+100 to Strength")]);
    const asc = { selectedAscendancyId: "Mercenary3", allocatedAscendancyNodeIds: ["58591", "58591"] };
    expect(scorer(g, ["start"], asc).score(["flat"])).toBe(48); // Raw attributes: 100 * .8, not doubled.
    expect(scorer(g, ["start"]).score(["flat"])).toBe(60);
  });

  it("does not count excluded weapon nodes or unselected attribute preferences", () => {
    const g = graph([node("flat", "+100 to Strength"), node("pct", "50% increased Attributes"), node("weapon", "+100 to Strength")]);
    const ids = ["start", "flat", "pct", "weapon"];
    const make = (preferences: PassiveOptimizationSettings["preferences"]) => createPassiveRouteScoring({ graph: g, ...settings,
      baseNodeIds: ["start"], baseEdgeKeys: [], goalNodeIds: [] }, ids, new Set([0]), [false, false, false, true], { ...settings, preferences });
    expect(make(settings.preferences).state(new Set([0, 1, 2, 3])).score).toBe(90);
    expect(make([{ id: "energyShield", weight: 3 }]).state(new Set([0, 1, 2])).score).toBe(0);
  });

  it("values newly added flat stats using an already allocated percentage multiplier", () => {
    const s = scorer(graph([node("percent", "7% increased Attributes"), node("flat", "+100 to Strength")]), ["start", "percent"]);
    expect(s.score([])).toBe(0);
    expect(s.score(["flat"])).toBeCloseTo(64.2);
  });

  it("preserves signed flat attribute penalties when percentages exist elsewhere in the tree", () => {
    const s = scorer(graph([node("penalty", "-5 to Strength"), node("percent", "7% increased Attributes")]));
    expect(s.score(["penalty"])).toBe(-3);
    expect(s.score(["penalty", "percent"])).toBeCloseTo(-3.21);
  });

  it("lets new percentages scale known fixed ascendancy attributes without rewarding them twice", () => {
    const fixed: TreeNode = { ...node("fixed", "+25 to Strength", "10% increased Attributes"),
      flags: { ascendancy: true }, ascendancy: { id: "Warrior1", name: "Titan", className: "Warrior", disabled: false } };
    const s = scorer(graph([fixed, node("flat", "+5 to any Attribute"), node("percent", "7% increased Attributes")]), ["start"],
      { selectedAscendancyId: "Warrior1", allocatedAscendancyNodeIds: ["fixed"] });
    expect(s.score([])).toBe(0);
    expect(s.score(["percent"])).toBeCloseTo(1.05); // 25 * .07 / 5 * 3.
    expect(s.score(["flat", "percent"])).toBeCloseTo(4.56); // 30 * 1.17 - 25 * 1.1 = 7.6.
  });

  it("combines Hulking Form's flat-stat rounding with unscaled travel and a notable multiplier", () => {
    const percent = { ...node("percent", "7% increased Attributes"), flags: { notable: true } };
    const s = scorer(graph([hulking, node("flat", "+5 to Strength"), { ...node("travel", "+5 to any Attribute"), flags: { attribute: true } }, percent]), ["start"], visibility);
    expect(s.score(["flat", "travel", "percent"])).toBeCloseTo(7.704); // (7 + 5) * 1.07 / 5 * 3.
  });
});
