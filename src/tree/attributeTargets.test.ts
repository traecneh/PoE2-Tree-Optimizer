import { describe, expect, it } from "vitest";
import { evaluateAttributeTargets, normalizeAttributeBaseline, normalizeAttributeTargets } from "./attributeTargets";
import { applyTravelAttributes } from "./travelAttributes";
import type { TreeGraph, TreeNode } from "./types";

const node = (id: string, ...stats: string[]): TreeNode => ({ id, stats, flags: { small: true }, position: { x: 0, y: 0 } });
function graph(...nodes: TreeNode[]): TreeGraph {
  return { schemaVersion: 1, gameVersion: "fixture", extractedAt: "fixture", source: { kind: "fixture", path: "attribute target fixtures" },
    nodes: Object.fromEntries(nodes.map(n => [n.id, n])), edges: [], groups: {}, classStarts: {}, bounds: { minX: 0, maxX: 1, minY: 0, maxY: 1 } };
}

describe("optional tree attribute targets", () => {
  it("normalizes optional flat base/gear inputs without coercing malformed saved values", () => {
    expect(normalizeAttributeBaseline({ strength: 100, dexterity: 20, intelligence: 0 })).toEqual({ strength: 100, dexterity: 20 });
    for (const value of [undefined, null, [], 100, { strength: "100" }, { strength: -1 }, { strength: 1.5 }, { strength: Infinity }, { strength: NaN }, { strength: Number.MAX_SAFE_INTEGER + 1 }]) {
      expect(normalizeAttributeBaseline(value)).toBeUndefined();
    }
    const input = { strength: 100 };
    expect(normalizeAttributeBaseline(input)).not.toBe(input);
    expect(evaluateAttributeTargets(graph(), [], undefined, { baseline: input })).toEqual([]);
  });

  it("combines flat base/gear and tree values before applying tree percentages and rounding once", () => {
    const g = graph(node("flat", "+10 to Strength"), node("percent", "20% increased Strength"));
    const options = { baseline: { strength: 100, dexterity: 20 } };
    expect(evaluateAttributeTargets(g, ["flat", "percent", "flat"], { strength: 133, dexterity: 20 }, options)[0]).toMatchObject({
      totals: { strength: 132, dexterity: 20, intelligence: 0 }, shortfalls: [{ attribute: "strength", missing: 1 }],
    });
    expect(evaluateAttributeTargets(g, ["percent"], { strength: 120 }, options)[0].shortfalls).toEqual([]);
    const fractions = graph(node("flat", "+9 to Strength"), node("percent", "10% increased Strength"));
    expect(evaluateAttributeTargets(fractions, ["flat", "percent"], { strength: 19 }, { baseline: { strength: 9 } })[0].totals.strength).toBe(19);
    expect(options.baseline).toEqual({ strength: 100, dexterity: 20 });
  });

  it("applies signed tree penalties and more/less effects to the baseline without inferring inherent benefits", () => {
    const g = graph(node("flat", "+20 to Strength", "-5 to Strength"), node("percent", "10% increased Attributes", "5% reduced Strength", "10% more Strength", "20% less Attributes", "Inherent bonuses gained from Attributes are doubled"));
    // (100 + 20 - 5) * (1 + .10 - .05) * 1.10 * .80 = 106.26, floored once.
    expect(evaluateAttributeTargets(g, ["flat", "percent"], { strength: 107 }, { baseline: { strength: 100 } })[0]).toMatchObject({ totals: { strength: 106 }, shortfalls: [{ missing: 1 }] });
  });

  it("shares base/gear across W1/W2 but applies each weapon tree's modifiers separately", () => {
    const g = graph(node("shared", "+5 to Strength"), node("w1", "+10 to Strength"), node("w2", "100% increased Strength"));
    const checks = evaluateAttributeTargets(g, ["shared"], { strength: 100 }, { baseline: { strength: 50 }, weaponSets: { 1: ["shared", "w1"], 2: ["w2"] } });
    expect(checks.map(check => check.totals.strength)).toEqual([65, 110]);
    expect(checks.map(check => check.shortfalls.map(row => row.missing))).toEqual([[35], []]);
  });

  it("does not assign untyped travel or double-count class starts when a baseline is supplied", () => {
    const g = graph({ ...node("start", "+100 to Strength"), flags: { classStart: true } }, node("travel", "+5 to any Attribute"));
    const check = evaluateAttributeTargets(g, ["start", "travel"], { strength: 100, intelligence: 105 }, { baseline: { strength: 100, intelligence: 100 } })[0];
    expect(check).toMatchObject({ totals: { strength: 100, intelligence: 100 }, unassigned: 5, shortfalls: [{ attribute: "intelligence", missing: 5 }] });
  });

  it("never applies Hulking Form to the baseline while retaining eligible small-node rounding", () => {
    const hulking = { ...node("30115", "50% increased effect of Small Passive Skills"), flags: { notable: true, ascendancy: true },
      ascendancy: { id: "Warrior1", name: "Titan", className: "Warrior", disabled: false } };
    const g = graph(hulking, node("flat", "+5 to Strength"), { ...node("travel", "+5 to Strength"), flags: { small: true, attribute: true } },
      { ...node("percent", "7% increased Attributes"), flags: { notable: true } });
    const check = evaluateAttributeTargets(g, ["flat", "travel", "percent"], { strength: 24 }, { baseline: { strength: 10 }, selectedAscendancyId: "Warrior1", allocatedAscendancyNodeIds: ["30115"] })[0];
    expect(check.totals.strength).toBe(23); // (10 + trunc(5 * 1.5) + 5) * 1.07.
    expect(check.shortfalls[0].missing).toBe(1);
  });

  it("normalizes only positive safe whole-number targets without coercing backup data", () => {
    expect(normalizeAttributeTargets({ strength: 20, dexterity: 15, intelligence: 0, extra: 999 })).toEqual({ strength: 20, dexterity: 15 });
    for (const value of [undefined, null, [], 12, "20", {}, { strength: -1 }, { strength: 2.5 }, { strength: "20" }, { strength: Infinity }, { strength: NaN }, { strength: Number.MAX_SAFE_INTEGER + 1 }]) {
      expect(normalizeAttributeTargets(value)).toBeUndefined();
    }
    const input = { strength: 20 };
    expect(normalizeAttributeTargets(input)).not.toBe(input);
    expect(evaluateAttributeTargets(graph(), [], undefined)).toEqual([]);
  });

  it("adds each node once and keeps combined/all-attribute lines scoped to the right types", () => {
    const g = graph(node("flat", "+10 to Strength", "+4 to Dexterity and Intelligence", "+3 to all Attributes"));
    expect(evaluateAttributeTargets(g, ["flat", "flat", "missing"], { strength: 15, dexterity: 7, intelligence: 8 })).toEqual([{
      scope: "Main", totals: { strength: 13, dexterity: 7, intelligence: 7 }, unassigned: 0,
      shortfalls: [{ attribute: "strength", target: 15, total: 13, missing: 2 }, { attribute: "intelligence", target: 8, total: 7, missing: 1 }],
    }]);
    expect(g.nodes.flat.stats).toEqual(["+10 to Strength", "+4 to Dexterity and Intelligence", "+3 to all Attributes"]);
  });

  it("stacks increased/reduced additively and more/less multiplicatively, rounding down before comparison", () => {
    const g = graph(node("flat", "+100 to Strength"), node("a", "10% increased Attributes"), node("b", "20% increased Strength"),
      node("reduced", "5% reduced Attributes"), node("more", "10% more Strength"), node("less", "20% less Attributes"));
    expect(evaluateAttributeTargets(g, Object.keys(g.nodes), { strength: 111 })[0]).toMatchObject({
      totals: { strength: 110 }, shortfalls: [{ attribute: "strength", missing: 1 }],
    });
    const small = graph(node("flat", "+5 to Strength"), node("percent", "7% increased Attributes"));
    expect(evaluateAttributeTargets(small, ["flat", "percent"], { strength: 6 })[0].shortfalls[0].missing).toBe(1);
  });

  it("includes negative flat stats and does not turn excessive reductions into positive attributes", () => {
    const g = graph(node("a", "+20 to Strength"), node("b", "-5 to Strength"), node("c", "200% reduced Strength"));
    expect(evaluateAttributeTargets(g, ["a", "b"], { strength: 16 })[0].totals.strength).toBe(15);
    expect(evaluateAttributeTargets(g, ["a", "b", "c"], { strength: 1 })[0].totals.strength).toBe(0);
  });

  it("never guesses how unassigned travel is distributed and respects explicit overrides", () => {
    const g = graph({ ...node("a", "+5 to any Attribute"), flags: { small: true, attribute: true } },
      { ...node("b", "+5 to any Attribute"), flags: { small: true, attribute: true } }, node("percent", "100% increased Strength"));
    const targets = { strength: 10, dexterity: 5 };
    expect(evaluateAttributeTargets(g, ["a", "b", "percent"], targets)[0]).toMatchObject({ totals: { strength: 0, dexterity: 0 }, unassigned: 10 });
    const assigned = applyTravelAttributes(g, { defaultAttribute: "strength", nodeOverrides: { b: "dexterity" } });
    expect(evaluateAttributeTargets(assigned, ["a", "b", "percent"], targets)[0]).toMatchObject({ totals: { strength: 10, dexterity: 5 }, unassigned: 0, shortfalls: [] });
    const unassigned = applyTravelAttributes(g, { defaultAttribute: "strength", nodeOverrides: { b: "unassigned" } });
    expect(evaluateAttributeTargets(unassigned, ["a", "b"], targets)[0]).toMatchObject({ totals: { strength: 5, dexterity: 0 }, unassigned: 5 });
  });

  it("checks W1 and W2 separately with shared nodes once, not the sum of both weapon trees", () => {
    const g = graph(node("shared", "+5 to Strength"), node("w1", "+10 to Strength"), node("w2", "+20 to Intelligence"));
    const checks = evaluateAttributeTargets(g, ["shared", "shared"], { strength: 15, intelligence: 20 }, { weaponSets: { 1: ["shared", "w1", "w1"], 2: ["w2"] } });
    expect(checks.map(check => check.totals)).toEqual([{ strength: 15, dexterity: 0, intelligence: 0 }, { strength: 5, dexterity: 0, intelligence: 20 }]);
    expect(checks.map(check => check.shortfalls.map(row => [row.attribute, row.missing]))).toEqual([[["intelligence", 20]], [["strength", 10]]]);
    expect(evaluateAttributeTargets(g, ["shared"], { strength: 5 }, { weaponSets: { 1: ["w1"], 2: [] } }).map(check => check.scope)).toEqual(["W1", "W2"]);
  });

  it("ignores class starts, other ascendancies and conditional, minion, inherent-benefit or conversion text", () => {
    const start = { ...node("start", "+100 to Strength"), flags: { classStart: true } };
    const asc = { ...node("asc", "+10 to Strength", "20% less Attributes", "Inherent bonuses gained from Attributes are doubled"),
      flags: { ascendancy: true }, ascendancy: { id: "chosen", name: "Chosen", className: "Warrior", disabled: false } };
    const other = { ...asc, id: "other", ascendancy: { ...asc.ascendancy, id: "other" }, stats: ["+999 to Strength"] };
    const conditional = node("conditional", "+100 to Strength while stationary", "100% increased Strength per Power Charge", "Minions have 100% increased Attributes", "Strength provides no bonus to Life");
    const g = graph(start, asc, other, conditional, node("flat", "+10 to Strength"));
    const check = evaluateAttributeTargets(g, Object.keys(g.nodes), { strength: 17 }, { selectedAscendancyId: "chosen", allocatedAscendancyNodeIds: ["asc", "asc", "other"] })[0];
    expect(check.totals.strength).toBe(16);
    expect(check.shortfalls[0].missing).toBe(1);
    g.nodes.asc.ascendancy!.disabled = true;
    expect(evaluateAttributeTargets(g, ["flat"], { strength: 10 }, { selectedAscendancyId: "chosen", allocatedAscendancyNodeIds: ["asc"] })[0].totals.strength).toBe(10);
  });

  it("applies allocated Hulking Form once to eligible small effects, never to travel", () => {
    const hulking = { ...node("30115", "50% increased effect of Small Passive Skills"), flags: { notable: true, ascendancy: true },
      ascendancy: { id: "Warrior1", name: "Titan", className: "Warrior", disabled: false } };
    const g = graph(hulking, node("flat", "+5 to Strength"), { ...node("travel", "+5 to Strength"), flags: { small: true, attribute: true } },
      { ...node("percent", "7% increased Attributes"), flags: { notable: true } });
    const check = evaluateAttributeTargets(g, ["flat", "travel", "percent", "30115"], { strength: 13 }, { selectedAscendancyId: "Warrior1", allocatedAscendancyNodeIds: ["30115", "30115"] })[0];
    expect(check.totals.strength).toBe(12); // (trunc(5 * 1.5) + 5) * 1.07, floored.
    expect(check.shortfalls[0].missing).toBe(1);
    expect(evaluateAttributeTargets(g, ["flat", "travel", "percent"], { strength: 13 })[0].totals.strength).toBe(10);
  });
});
