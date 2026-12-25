import type { TreeGraph } from "./types";

// The jewel's class names differ from the internal IDs of the six shared starts.
export const splitPersonalityStarts = {
  MARAUDER: "Warrior", RANGER: "Ranger", WITCH: "Sorceress",
  DUELIST: "Mercenary", TEMPLAR: "Templar", SIX: "Shadow",
} as const;
export type SplitPersonality = { socketId: string; classId: keyof typeof splitPersonalityStarts };

export function isSplitPersonality(value: unknown): value is SplitPersonality {
  return !!value && typeof value === "object" && "socketId" in value && typeof value.socketId === "string"
    && "classId" in value && typeof value.classId === "string" && Object.hasOwn(splitPersonalityStarts, value.classId);
}

export function reachableAllocation(graph: TreeGraph, starts: ReadonlySet<string>, nodes: ReadonlySet<string>, edgeKeys: string[]) {
  const adjacent = new Map<string, string[]>();
  for (const key of edgeKeys) {
    const [a, b] = key.split("::");
    if (!nodes.has(a) || !nodes.has(b)) continue;
    for (const [id, other] of [[a, b], [b, a]]) {
      const neighbors = adjacent.get(id) ?? [];
      neighbors.push(other);
      adjacent.set(id, neighbors);
    }
  }
  const reached = new Set(starts);
  for (const id of reached) {
    for (const next of adjacent.get(id) ?? []) {
      if (!graph.nodes[next]?.flags.classStart) reached.add(next);
    }
  }
  return reached;
}

export function splitPersonalityRoot(
  graph: TreeGraph, jewel: SplitPersonality | undefined, starts: ReadonlySet<string>, nodes: ReadonlySet<string>, edges: string[],
) {
  if (!isSplitPersonality(jewel)) return;
  const socket = graph.nodes[jewel.socketId];
  if (!socket?.flags.jewelSocket || socket.flags.ascendancy || !nodes.has(jewel.socketId)) return;
  // A jewel cannot supply the only route to the socket powering it.
  if (!reachableAllocation(graph, starts, nodes, edges).has(jewel.socketId)) return;
  return graph.classStarts[jewel.classId];
}
