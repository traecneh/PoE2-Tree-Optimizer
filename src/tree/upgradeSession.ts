import { prepareUpgradeRanking, rankPreparedUpgrades, type UpgradeRequest, type UpgradeResult } from "./recommendedUpgrades";
import type { TreeGraph } from "./types";

export type RankMessage = {
  id: number;
  graph?: TreeGraph;
  input: Omit<UpgradeRequest["input"], "graph">;
  mainLimit: number;
  budget: number;
};
export type RankingReply = { id: number; through: number; result: UpgradeResult };

// All snapshots here are private structured clones owned by this worker.
export function createUpgradeSession(send: (reply: RankingReply) => void) {
  const hashes = new WeakMap<TreeGraph, string>();
  let graph: TreeGraph | undefined;
  let background: ReturnType<typeof setTimeout> | undefined;
  return ({ id, input, graph: snapshot, mainLimit, budget }: RankMessage) => {
    clearTimeout(background);
    if (snapshot) graph = snapshot;
    const fail = (error: unknown) => send({ id, through: Infinity, result: {
      upgrades: [], error: error instanceof Error ? error.message : "Could not rank upgrades.",
    } });
    try {
      if (!graph) throw new Error("Missing tree snapshot. Reopen the recommendations.");
      const prepared = prepareUpgradeRanking({ input: { ...input, graph }, mainLimit }, hashes);
      const through = Math.max(15, budget);
      const finish = () => {
        try {
          send({ id, through: Infinity, result: rankPreparedUpgrades(prepared) });
        } catch (error) { fail(error); }
      };
      if ("error" in prepared || prepared.distance[prepared.distance.length - 1] <= through) return finish();
      const nearby = rankPreparedUpgrades(prepared, through);
      // An empty radius needs the full result to report the first matching cost.
      if (!nearby.upgrades.length) return finish();
      send({ id, through, result: nearby });
      // Allow a newer allocation or priority change to supersede this pass.
      background = setTimeout(finish, 0);
    } catch (error) { fail(error); }
  };
}
