import type { TreeGraph, TreeNode } from "./types";

export const travelAttributeChoices = [
  { value: "unassigned", label: "Unassigned" },
  { value: "strength", label: "Strength" },
  { value: "dexterity", label: "Dexterity" },
  { value: "intelligence", label: "Intelligence" },
] as const;
export type TravelAttribute = typeof travelAttributeChoices[number]["value"];
export type TravelAttributeSettings = {
  defaultAttribute?: TravelAttribute;
  nodeOverrides?: Record<string, TravelAttribute>;
};

const travelStat = /^\+(\d+(?:\.\d+)?) to (?:any Attribute|Strength|Dexterity|Intelligence)$/i;
const isAttribute = (value: unknown): value is TravelAttribute => travelAttributeChoices.some(choice => choice.value === value);
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

export function isTravelAttributeNode(node: TreeNode | undefined): node is TreeNode {
  return !!node?.flags.attribute && !node.flags.classStart && !node.flags.ascendancy && !node.ascendancy
    && !node.flags.notable && !node.flags.keystone && !node.flags.mastery && !node.flags.jewelSocket
    && node.stats.length === 1 && travelStat.test(node.stats[0].trim());
}

export function normalizeTravelAttributes(value: unknown, graph?: TreeGraph): TravelAttributeSettings | undefined {
  if (!isRecord(value)) return;
  const defaultAttribute = isAttribute(value.defaultAttribute) && value.defaultAttribute !== "unassigned" ? value.defaultAttribute : undefined;
  const entries = isRecord(value.nodeOverrides) ? Object.entries(value.nodeOverrides)
    .filter((entry): entry is [string, TravelAttribute] => !!entry[0] && !["__proto__", "constructor", "prototype"].includes(entry[0])
      && isAttribute(entry[1]) && (!graph || isTravelAttributeNode(graph.nodes[entry[0]]))) : [];
  if (!defaultAttribute && !entries.length) return;
  return { ...(defaultAttribute ? { defaultAttribute } : {}), ...(entries.length ? { nodeOverrides: Object.fromEntries(entries) } : {}) };
}

export function resolvedTravelAttribute(settings: TravelAttributeSettings | undefined, nodeId: string): TravelAttribute {
  return settings?.nodeOverrides && Object.hasOwn(settings.nodeOverrides, nodeId)
    ? settings.nodeOverrides[nodeId] : settings?.defaultAttribute ?? "unassigned";
}

export function applyTravelAttributes(graph: TreeGraph, value: TravelAttributeSettings | undefined): TreeGraph {
  const settings = normalizeTravelAttributes(value, graph);
  if (!settings) return graph;
  let changed = false;
  const nodes = Object.fromEntries(Object.entries(graph.nodes).map(([id, node]) => {
    const attribute = resolvedTravelAttribute(settings, id);
    if (!isTravelAttributeNode(node) || attribute === "unassigned") return [id, node];
    const label = travelAttributeChoices.find(choice => choice.value === attribute)!.label;
    const stat = `+${travelStat.exec(node.stats[0].trim())![1]} to ${label}`;
    if (node.name === label && node.stats[0] === stat) return [id, node];
    changed = true;
    return [id, { ...node, name: label, stats: [stat] }];
  }));
  // Layout, flags, edges and the extracted graph remain untouched.
  return changed ? { ...graph, nodes } : graph;
}
