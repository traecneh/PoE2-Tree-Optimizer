import { addAttributeStat, emptyAttributeTotals, parseAttributeStat } from "./attributePassives";
import { allocatedScoringAscendancyNodes, effectivePreferenceNode, hasAllocatedHulkingForm } from "./passiveTreeEffects";
import type { TreeGraph } from "./types";

export const targetAttributes = [
  { id: "strength", label: "Strength", shortLabel: "STR" },
  { id: "dexterity", label: "Dexterity", shortLabel: "DEX" },
  { id: "intelligence", label: "Intelligence", shortLabel: "INT" },
] as const;
export type TargetAttribute = typeof targetAttributes[number]["id"];
export type AttributeTargets = Partial<Record<TargetAttribute, number>>;
export type AttributeBaseline = Partial<Record<TargetAttribute, number>>;
export type AttributeTargetCheck = {
  scope: "Main" | "W1" | "W2";
  totals: Record<TargetAttribute, number>;
  unassigned: number;
  shortfalls: { attribute: TargetAttribute; target: number; total: number; missing: number }[];
};

export function normalizeAttributeTargets(value: unknown): AttributeTargets | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const entries = targetAttributes.flatMap(({ id }) => {
    const amount = (value as Record<string, unknown>)[id];
    return typeof amount === "number" && Number.isSafeInteger(amount) && amount > 0 ? [[id, amount] as const] : [];
  });
  return entries.length ? Object.fromEntries(entries) : undefined;
}

export function normalizeAttributeBaseline(value: unknown): AttributeBaseline | undefined {
  return normalizeAttributeTargets(value);
}

export function attributeBaselineKey(value: AttributeBaseline | undefined): string {
  const baseline = normalizeAttributeBaseline(value);
  return JSON.stringify(targetAttributes.map(({ id }) => baseline?.[id] ?? 0));
}

export function isAttributeBaseline(value: unknown): value is AttributeBaseline {
  return !!value && typeof value === "object" && !Array.isArray(value)
    && Object.entries(value).every(([id, amount]) => targetAttributes.some(attribute => attribute.id === id)
      && typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 0);
}

export function evaluateAttributeTargets(graph: TreeGraph, mainNodeIds: Iterable<string>, value: AttributeTargets | undefined, options: {
  baseline?: AttributeBaseline;
  selectedAscendancyId?: string;
  allocatedAscendancyNodeIds?: string[];
  weaponSets?: { 1: string[]; 2: string[] };
} = {}): AttributeTargetCheck[] {
  const targets = normalizeAttributeTargets(value);
  if (!targets) return [];
  const baseline = normalizeAttributeBaseline(options.baseline);
  const ascendancies = allocatedScoringAscendancyNodes(graph, options).filter(node => !node.flags.classStart);
  const hulkingForm = hasAllocatedHulkingForm(ascendancies);
  const main = [...new Set(mainNodeIds)].flatMap(id => {
    const node = graph.nodes[id];
    return node && !node.flags.classStart && !node.flags.ascendancy && !node.ascendancy ? [node] : [];
  });
  const weaponSets = options.weaponSets ?? { 1: [], 2: [] };
  const scopes = weaponSets[1].length || weaponSets[2].length
    ? [{ scope: "W1" as const, ids: weaponSets[1] }, { scope: "W2" as const, ids: weaponSets[2] }]
    : [{ scope: "Main" as const, ids: [] }];
  return scopes.map(({ scope, ids }) => {
    const nodes = new Map([...main, ...ascendancies].map(node => [node.id, node]));
    for (const id of ids) {
      const node = graph.nodes[id];
      if (node && !node.flags.classStart && !node.flags.ascendancy && !node.ascendancy) nodes.set(id, node);
    }
    const totals = emptyAttributeTotals();
    targetAttributes.forEach(({ id }, i) => { totals.flat[i] = baseline?.[id] ?? 0; });
    for (const node of nodes.values()) {
      for (const line of effectivePreferenceNode(node, hulkingForm, {}).stats) {
        const stat = parseAttributeStat(line);
        if (stat) addAttributeStat(totals, stat);
      }
    }
    // Non-tree flat values join the tree before its multipliers; round only once.
    const amounts = totals.flat.map((flat, i) => Math.floor(flat * Math.max(0, 1 + totals.increased[i] / 100) * totals.more[i] + 1e-9));
    const typed = { strength: amounts[0], dexterity: amounts[1], intelligence: amounts[2] };
    return { scope, totals: typed, unassigned: amounts[3], shortfalls: targetAttributes.flatMap(({ id }) => {
      const target = targets[id];
      return target && typed[id] < target ? [{ attribute: id, target, total: typed[id], missing: target - typed[id] }] : [];
    }) };
  });
}
