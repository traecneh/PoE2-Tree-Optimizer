import type { TreeGraph } from "./types";

export const reusedTrapId = "27417";
export const pactId = "9609";
export type TrapChoice = "pact" | "expert";

// Both patches use the PoB tree label 1_0. An allocated passive exclusive
// to 1.0.1 is stronger evidence than a shared label or a save date.
const addedIn101 = new Set([
  "8618", pactId, "16395", "21486", "22031", "26821", "36499", "39192",
  "39696", "49751", "52548", "54612", "55540", "59154", "64037",
]);

export function trapResolution(
  graph: TreeGraph, ids: readonly string[], sourceVersion?: string, savedAt?: string,
): TrapChoice | "ask" | undefined {
  if (!ids.includes(reusedTrapId) || graph.nodes[reusedTrapId]?.name !== "Explosives Expert"
    || graph.nodes[pactId]?.name !== "Prospero's Pact") return;
  if (ids.some(id => addedIn101.has(id))) return "expert";

  const version = sourceVersion?.trim().replaceAll("_", ".");
  if (version && /^1\.0\.0[a-z]?$/.test(version)) return "pact";
  // Earlier trees had Destructive Apparatus at this ID, not Prospero's Pact.
  if (version && /^\d+\.\d+/.test(version) && version !== "1.0") return "expert";
  if (ids.includes("18849")) return "pact"; // Shaper of Winter only survived through 1.0.0.
  if (savedAt) {
    // Old, unscored saves did not carry a snapshot version. Limit the date
    // fallback to the two known Atlas extracts, using the last save, not creation.
    const time = Date.parse(savedAt);
    if (time >= Date.parse("2026-12-25T05:44:36.314Z")) return "expert";
    if (time >= Date.parse("2026-12-11T12:06:57.987Z")) return "pact";
    if (Number.isFinite(time)) return "expert";
  }
  return "ask";
}
