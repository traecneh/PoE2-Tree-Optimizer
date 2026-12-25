import { pactId, reusedTrapId, trapResolution } from "../tree/prosperosPact";
import { reachableAllocation } from "../tree/splitPersonality";
import type { SavedBuild } from "../tree/savedBuilds";
import type { TreeGraph } from "../tree/types";
import { allocationPlanNodeIds, discardAllocationPlanPreview, filterEdgeKeysToNodeIds } from "./allocationPlan";

export function savedTrapResolution(build: SavedBuild, graph: TreeGraph) {
  const state = build.state;
  const ids = [...state.buildGoalNodeIds, ...allocationPlanNodeIds(state.allocationPlan),
    ...state.weaponSetAllocationNodeIds[1], ...state.weaponSetAllocationNodeIds[2],
    ...state.ascendancyAllocationNodeIds];
  return trapResolution(graph, ids, state.treeVersion ?? state.allocationScore?.scoreVersion.treeVersion
    ?? state.optimizedRouteChoice?.scoreVersion?.treeVersion, build.updatedAt);
}

// The new location is across the tree. Restore the intent as a goal, without
// fabricating a paid path, dropping other branches, or overwriting the backup.
export function restoreProsperosPact(build: SavedBuild, graph: TreeGraph): SavedBuild {
  const state = build.state;
  const plan = state.allocationPlan;
  const withoutOld = (ids: string[]) => ids.filter(id => id !== reusedTrapId);
  const committed = withoutOld(plan.committedNodePath);
  const roots = new Set(committed.filter(id => graph.nodes[id]?.flags.classStart));
  const before = reachableAllocation(graph, roots, new Set(plan.committedNodePath), plan.committedEdgeKeys);
  const reached = reachableAllocation(graph, roots, new Set(committed), plan.committedEdgeKeys);
  // A point at the old location can still be essential as a connector.
  const keepConnector = plan.committedNodePath.includes(reusedTrapId)
    && (committed.some(id => before.has(id) && !reached.has(id)) || state.weaponSetAttachmentNodeIds?.includes(reusedTrapId));
  const touchesRoute = allocationPlanNodeIds(plan).includes(reusedTrapId);
  const allocationPlan = touchesRoute ? discardAllocationPlanPreview(plan) : plan;
  const weapons = state.weaponSetAllocationNodeIds;
  return {
    ...build,
    state: {
      ...state,
      treeVersion: graph.gameVersion,
      buildGoalNodeIds: [...new Set([...withoutOld(state.buildGoalNodeIds), pactId])],
      allocationPlan: keepConnector ? allocationPlan : {
        ...allocationPlan,
        committedNodePath: committed,
        committedEdgeKeys: filterEdgeKeysToNodeIds(plan.committedEdgeKeys, committed),
      },
      weaponSetAllocationNodeIds: { 1: withoutOld(weapons[1]), 2: withoutOld(weapons[2]) },
      optimizedRouteChoice: undefined,
      allocationScore: undefined,
    },
  };
}
