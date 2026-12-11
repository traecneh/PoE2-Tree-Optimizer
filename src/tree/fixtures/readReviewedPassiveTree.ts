import { readFileSync } from "node:fs";
import type { TreeGraph } from "../types";

// These inventories describe the reviewed 0.5.5 wording, counts and values.
// Keep them reproducible when the deployed graph moves to a new game patch.
export function readReviewedPassiveTree(): Pick<TreeGraph, "nodes"> {
  const source = new URL("./reviewed-0.5.5h-passive-nodes.json", import.meta.url);
  return { nodes: JSON.parse(readFileSync(source, "utf8")) as TreeGraph["nodes"] };
}
