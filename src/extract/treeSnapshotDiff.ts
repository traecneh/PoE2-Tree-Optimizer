import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { treeEdgeKey } from "../tree/pathAllocation";
import type { PassiveIconAsset, PassiveIconAssetManifest } from "../tree/passiveIconAssets";
import type { TreeGraph, TreeNode } from "../tree/types";

export function compareTreeGraphs(before: TreeGraph, after: TreeGraph) {
  return {
    nodes: compareRecords(before.nodes, after.nodes),
    connections: compareRecords(
      Object.fromEntries(before.edges.map(edge => [treeEdgeKey(edge.from, edge.to), edge])),
      Object.fromEntries(after.edges.map(edge => [treeEdgeKey(edge.from, edge.to), edge])),
    ),
    groups: compareRecords(before.groups, after.groups),
    classStarts: compareRecords(before.classStarts, after.classStarts),
    bounds: compareRecords({ bounds: before.bounds }, { bounds: after.bounds }),
    schema: compareRecords({ version: before.schemaVersion }, { version: after.schemaVersion }),
  };
}

export function readSnapshotIcons(assetsDir: string, manifest: PassiveIconAssetManifest) {
  const icons: Record<string, PassiveIconAsset & { sha256: string }> = {};
  for (const icon of manifest.icons) {
    if (!/^[a-z0-9-]+$/.test(icon.assetKey) || Object.hasOwn(icons, icon.assetKey)) {
      throw new Error(`Invalid or duplicate icon asset key in ${assetsDir}: ${icon.assetKey}`);
    }
    const png = readFileSync(join(assetsDir, "icons", `${icon.assetKey}.png`));
    icons[icon.assetKey] = { ...icon, sha256: createHash("sha256").update(png).digest("hex") };
  }
  return icons;
}

export function compareRecords<T>(before: Record<string, T>, after: Record<string, T>) {
  const added: { id: string; value: T }[] = [];
  const removed: { id: string; value: T }[] = [];
  const changed: { id: string; before: T; after: T; fields: string[] }[] = [];

  for (const [id, value] of Object.entries(before)) {
    if (!Object.hasOwn(after, id)) {
      removed.push({ id, value });
      continue;
    }
    const next = after[id];
    if (!isDeepStrictEqual(value, next)) {
      const fields = typeof value === "object" && value !== null && typeof next === "object" && next !== null
        ? changedFields(value, next)
        : [];
      changed.push({ id, before: value, after: next, fields });
    }
  }
  for (const [id, value] of Object.entries(after)) {
    if (!Object.hasOwn(before, id)) added.push({ id, value });
  }

  return {
    beforeCount: Object.keys(before).length,
    afterCount: Object.keys(after).length,
    added,
    removed,
    changed,
  };
}

function changedFields(before: object, after: object): string[] {
  const left = before as Record<string, unknown>;
  const right = after as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])]
    .filter(field => !isDeepStrictEqual(left[field], right[field]));
}

export function describeNodeChanges(nodes: ReturnType<typeof compareRecords<TreeNode>>) {
  const summarize = (kind: string, node: TreeNode, fields?: string[]) => ({
    prominent: Boolean(node.flags.notable || node.flags.keystone || node.flags.ascendancy),
    text: `- ${kind} ${node.name ?? "Unnamed passive"} (node ${node.id})${fields?.length ? ` · ${fields.join(", ")}` : ""}`,
  });
  const examples = [
    ...nodes.added.map(({ value }) => summarize("Added", value)),
    ...nodes.removed.map(({ value }) => summarize("Removed", value)),
    ...nodes.changed.map(({ before, after, fields }) => {
      const rename = before.name !== after.name && before.name ? `Renamed ${before.name} to` : "Changed";
      return summarize(rename, after, fields);
    }),
  ];
  return examples.sort((a, b) => Number(b.prominent) - Number(a.prominent)).slice(0, 12).map(({ text }) => text);
}
