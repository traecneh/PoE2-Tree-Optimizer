import { addAttributeStat, emptyAttributeTotals, modeledAttributeTotal, parseAttributeStat, type AttributeTotals } from "./attributePassives";
import { allocatedScoringAscendancyNodes, effectivePreferenceNode, hasAllocatedHulkingForm } from "./passiveTreeEffects";
import { passivePreferenceCatalog, passivePreferenceValues, type PassiveOptimizationSettings } from "./passivePreferences";
import type { BuildGoalsOptimizeRequest } from "./buildGoalsOptimizer";
import { normalizeAttributeBaseline, targetAttributes } from "./attributeTargets";

export function createPassiveRouteScoring(request: BuildGoalsOptimizeRequest, nodeIds: string[], base: Set<number>, blocked: boolean[], settings: PassiveOptimizationSettings) {
  const baseline = normalizeAttributeBaseline(request.attributeBaseline);
  const ascendancies = allocatedScoringAscendancyNodes(request.graph, request.visibility);
  const hulkingForm = hasAllocatedHulkingForm(ascendancies);
  const nodes = nodeIds.map(id => effectivePreferenceNode(request.graph.nodes[id], hulkingForm, settings));
  const values = nodes.map((node, i) => blocked[i] ? {} : passivePreferenceValues(node, settings));
  const attributes = nodes.map((node, i) => blocked[i] ? [] : node.stats.flatMap(line => {
    const parsed = parseAttributeStat(line);
    return parsed ? [parsed] : [];
  }));
  const fixedAttributes = ascendancies.flatMap(node => node.stats.flatMap(line => {
    const parsed = parseAttributeStat(line);
    // Fixed ascendancy attributes are not new cost/reward, but new percentages can scale them.
    return parsed ? [parsed] : [];
  }));
  const attributeWeight = settings.preferences.find(p => p.id === "attributes")?.weight ?? 0;
  const dynamic = attributeWeight > 0 && [...fixedAttributes, ...attributes.flat()].some(s => s.kind !== "flat");
  const linearScores = values.map((v, i) => base.has(i) || blocked[i] ? 0 : settings.preferences.reduce((sum, p) => sum
    + (dynamic && p.id === "attributes" ? 0 : v[p.id] ?? 0) / passivePreferenceCatalog.find(e => e.id === p.id)!.scale * p.weight, 0));
  const initialAttributes = () => {
    const totals = emptyAttributeTotals();
    targetAttributes.forEach(({ id }, i) => { totals.flat[i] = baseline?.[id] ?? 0; });
    fixedAttributes.forEach(stat => addAttributeStat(totals, stat));
    return totals;
  };
  const addAttributes = (totals: AttributeTotals, indexes: Iterable<number>) => {
    for (const i of indexes) attributes[i].forEach(stat => addAttributeStat(totals, stat));
    return totals;
  };
  const baseAttributes = dynamic ? modeledAttributeTotal(addAttributes(initialAttributes(), base)) : 0;
  const state = (indexes: ReadonlySet<number>) => {
    const totals = dynamic ? addAttributes(initialAttributes(), indexes) : initialAttributes();
    const linear = [...indexes].reduce((sum, i) => sum + linearScores[i], 0);
    return { indexes, totals, score: linear + (dynamic ? (modeledAttributeTotal(totals) - baseAttributes) / 5 * attributeWeight : 0) };
  };
  const gain = (current: ReturnType<typeof state>, added: Iterable<number>) => {
    const fresh = [...new Set(added)].filter(i => !current.indexes.has(i));
    const linear = fresh.reduce((sum, i) => sum + linearScores[i], 0);
    if (!dynamic) return linear;
    const totals: AttributeTotals = { flat: [...current.totals.flat], increased: [...current.totals.increased], more: [...current.totals.more] };
    addAttributes(totals, fresh);
    return linear + (modeledAttributeTotal(totals) - modeledAttributeTotal(current.totals)) / 5 * attributeWeight;
  };
  const marginals = (indexes: ReadonlySet<number>) => {
    if (!dynamic) return linearScores;
    const current = state(indexes);
    return nodeIds.map((_, i) => {
      if (blocked[i] || base.has(i)) return 0;
      if (!indexes.has(i)) return gain(current, [i]);
      const without = new Set(indexes);
      without.delete(i);
      return current.score - state(without).score;
    });
  };
  const contributions = (indexes: ReadonlySet<number>) => settings.preferences.map(p => {
    const effect = passivePreferenceCatalog.find(e => e.id === p.id)!;
    const added = [...indexes].filter(i => !base.has(i));
    const value = dynamic && p.id === "attributes"
      ? modeledAttributeTotal(addAttributes(initialAttributes(), indexes)) - baseAttributes
      : added.reduce((sum, i) => sum + (values[i][p.id] ?? 0), 0);
    return { id: p.id, label: effect.label, score: value / effect.scale * p.weight,
      nodeCount: added.filter(i => dynamic && p.id === "attributes" ? attributes[i].length > 0 : (values[i][p.id] ?? 0) !== 0).length };
  });
  return { state, gain, marginals, contributions, dynamic, hulkingForm };
}
