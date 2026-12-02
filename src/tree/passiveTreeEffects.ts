import { parseAttributeStat } from "./attributePassives";
import { passivePreferenceValues, type PassivePreferenceContext } from "./passivePreferences";
import type { TreeGraph, TreeNode } from "./types";

export function allocatedScoringAscendancyNodes(graph: TreeGraph, visibility?: {
  selectedAscendancyId?: string; allocatedAscendancyNodeIds?: string[];
}): TreeNode[] {
  return [...new Set(visibility?.allocatedAscendancyNodeIds ?? [])].flatMap(id => {
    const node = graph.nodes[id];
    return node?.flags.ascendancy && node.ascendancy?.id === visibility?.selectedAscendancyId
      && !node.ascendancy?.disabled ? [node] : [];
  });
}

export function hasAllocatedHulkingForm(nodes: TreeNode[]): boolean {
  return nodes.some(node => node.id === "30115" && node.ascendancy?.id === "Warrior1"
    && node.stats.includes("50% increased effect of Small Passive Skills"));
}

export function effectivePreferenceNode(node: TreeNode, hulkingForm: boolean, context: PassivePreferenceContext): TreeNode {
  if (!hulkingForm || !node.flags.small || node.flags.attribute || node.flags.notable || node.flags.keystone
    || node.flags.classStart || node.flags.mastery || node.flags.jewelSocket || node.flags.ascendancy || node.ascendancy) return node;
  return { ...node, stats: node.stats.map(line => {
    const numbers = [...line.matchAll(/[+-]?\d+(?:\.\d+)?/g)];
    // Only reviewed single-value lines. Never scale distances, conditions or timers.
    if (numbers.length !== 1 || !parseAttributeStat(line)
      && Object.keys(passivePreferenceValues({ ...node, stats: [line] }, context)).length === 0) return line;
    const token = numbers[0][0], value = Number(token);
    const negative = value < 0 || /\b(reduced|lose)\b/i.test(line);
    const signed = Math.abs(value) * (negative ? -1 : 1);
    const precision = /regenerate .*% of maximum (life|mana|energy shield) per second/i.test(line) ? 2
      : /regenerate .* (life|mana|energy shield) per second/i.test(line) || !Number.isInteger(value) ? 1 : 0;
    const factor = 10 ** precision;
    const scaled = precision ? Math.floor(signed * 1.5 * factor + 1e-9) / factor
      : Math.trunc(Math.round(signed * 1.5 * 100) / 100);
    const replacement = `${token.startsWith("-") ? "-" : token.startsWith("+") ? "+" : ""}${Math.abs(scaled)}`;
    return line.slice(0, numbers[0].index) + replacement + line.slice(numbers[0].index! + token.length);
  }) };
}
