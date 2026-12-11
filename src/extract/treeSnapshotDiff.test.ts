import { describe, expect, it } from "vitest";
import type { TreeGraph, TreeNode } from "../tree/types";
import { compareTreeGraphs } from "./treeSnapshotDiff";

function node(id: string, name: string): TreeNode {
  return { id, name, stats: ["5% increased Damage"], position: { x: 0, y: 0 }, flags: {} };
}

function snapshot(): TreeGraph {
  return {
    schemaVersion: 1,
    gameVersion: "0.5.5f",
    extractedAt: "2026-11-06T00:00:00Z",
    source: { kind: "fixture", path: "before.json" },
    nodes: { "1": node("1", "Damage"), "2": node("2", "Attack Damage"), "3": node("3", "Old Passive") },
    edges: [{ from: "1", to: "2", connectionOrbit: 1 }, { from: "1", to: "3" }],
    groups: { "1": { id: "1", nodeIds: ["1", "2", "3"] } },
    classStarts: { Warrior: "1" },
    bounds: { minX: 0, maxX: 10, minY: 0, maxY: 10 },
  };
}

describe("tree snapshot comparison", () => {
  it("ignores source metadata and edge array order", () => {
    const before = snapshot();
    const after = snapshot();
    after.gameVersion = "0.5.5h";
    after.extractedAt = "2026-12-02T00:00:00Z";
    after.source.path = "after.json";
    after.edges.reverse();

    for (const change of Object.values(compareTreeGraphs(before, after))) {
      expect(change).toMatchObject({ added: [], removed: [], changed: [] });
    }
  });

  it("reports same-count replacements and actual field edits by stable ID", () => {
    const before = snapshot();
    const after = snapshot();
    after.nodes["2"].stats = ["7% increased Damage"];
    delete after.nodes["3"];
    after.nodes["4"] = node("4", "New Passive");
    after.edges = [{ from: "1", to: "2", connectionOrbit: -1 }, { from: "1", to: "4" }];
    after.groups["1"].nodeIds = ["1", "2", "4"];
    after.classStarts.Warrior = "2";

    const diff = compareTreeGraphs(before, after);
    expect(diff.nodes).toMatchObject({
      added: [{ id: "4" }],
      removed: [{ id: "3" }],
      changed: [{ id: "2", fields: ["stats"], before: before.nodes["2"], after: after.nodes["2"] }],
    });
    expect(diff.connections).toMatchObject({
      added: [{ value: { to: "4" } }],
      removed: [{ value: { to: "3" } }],
      changed: [{ fields: ["connectionOrbit"] }],
    });
    expect(diff.groups.changed[0].fields).toEqual(["nodeIds"]);
    expect(diff.classStarts.changed[0]).toMatchObject({ id: "Warrior", before: "1", after: "2" });
  });
});
