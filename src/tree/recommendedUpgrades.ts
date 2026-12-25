import { prepareAllocatedTreeScoring, type AllocatedTreeScoreInputs } from "./allocatedTreeScore";
import { createPassiveRouteScoring } from "./passiveRouteScoring";
import { countMainPassivePoints, passivePointLimit } from "./passivePointBudget";

export type Upgrade = {
  id: string;
  /** Includes the already-paid attachment at index zero. */
  path: string[];
  cost: number;
  gain: number;
  nodeGain: number;
  perPoint: number;
};

export type UpgradeRequest = { input: AllocatedTreeScoreInputs; mainLimit: number };
export type UpgradeResult = { upgrades: Upgrade[]; error?: string };
export type UpgradeHeatmap = ReadonlyMap<string, Upgrade & { intensity: number }>;

export function remainingPoints({ input, mainLimit }: UpgradeRequest) {
  const maximum = passivePointLimit({
    graph: input.graph, rootNodeId: input.rootNodeId, baseNodeIds: input.nodeIds,
    visibility: { selectedAscendancyId: input.selectedAscendancyId, allocatedAscendancyNodeIds: input.allocatedAscendancyNodeIds },
  });
  return Math.max(0, Math.min(maximum, mainLimit) - countMainPassivePoints(input.graph, input.nodeIds));
}

// Rank once for the committed tree. Changing the display budget only filters
// this list, so stepping between different radii doesn't rerun the scorer.
export function rankUpgrades(options: UpgradeRequest): UpgradeResult {
  const prepared = prepareAllocatedTreeScoring(options.input);
  if (prepared.status === "error") return { upgrades: [], error: prepared.message };
  const { request, settings } = prepared;
  const remaining = remainingPoints(options);
  if (!remaining) return { upgrades: [] };

  // The validated graph omits locked nodes, foreign starts and weapon passives.
  const neighbors = new Map<string, string[]>();
  function connect(a: string, b: string) {
    const list = neighbors.get(a);
    if (list) list.push(b);
    else neighbors.set(a, [b]);
  }
  for (const { from, to } of request.graph.edges) {
    connect(from, to);
    connect(to, from);
  }
  const ids = [...request.baseNodeIds].sort();
  const base = new Set(ids.map((_, i) => i));
  const byId = new Map(ids.map((id, i) => [id, i]));
  const distance = ids.map(() => 0);
  for (let i = 0; i < ids.length && distance[i] < remaining; i++) {
    for (const id of neighbors.get(ids[i]) ?? []) {
      if (byId.has(id)) continue;
      byId.set(id, ids.length);
      ids.push(id);
      distance.push(distance[i] + 1);
    }
  }

  const scorer = createPassiveRouteScoring(request, ids, base, ids.map(() => false), settings);
  const current = scorer.state(base);
  const linear = scorer.dynamic ? undefined : scorer.marginals(base);
  const paths = ids.map((_, i) => [i]);
  const scores = new Float64Array(ids.length);
  const upgrades: Upgrade[] = [];
  // Breadth-first order guarantees that every shortest predecessor has
  // already been evaluated. Keep one best prefix per node. Percentage-based
  // attribute gains must be evaluated on the combined path, including gear.
  for (let i = base.size; i < ids.length; i++) {
    const id = ids[i];
    const cost = distance[i];
    let best = -1;
    let gain = -Infinity;
    for (const adjacent of neighbors.get(id) ?? []) {
      const p = byId.get(adjacent);
      if (p === undefined || distance[p] !== cost - 1) continue;
      const value = linear ? scores[p] + linear[i] : scorer.gain(current, [...paths[p], i]);
      if (value > gain || (value === gain && adjacent < ids[best])) {
        best = p;
        gain = value;
      }
    }
    if (best < 0) continue;
    paths[i] = [...paths[best], i];
    scores[i] = gain;
    const nodeGain = gain - scores[best];
    // A neutral travel node past a valuable passive is not another upgrade.
    if (nodeGain > 1e-9 && gain > 1e-9 && Number.isFinite(gain)) {
      upgrades.push({ id, cost, path: paths[i].map(j => ids[j]), gain, nodeGain, perPoint: gain / cost });
    }
  }
  upgrades.sort((a, b) => Math.abs(a.perPoint - b.perPoint) > 1e-9
    ? b.perPoint - a.perPoint : a.cost - b.cost || a.id.localeCompare(b.id));
  return { upgrades };
}

export function upgradesWithinBudget(upgrades: Upgrade[], budget: number) {
  return upgrades.filter(upgrade => upgrade.cost <= budget);
}
