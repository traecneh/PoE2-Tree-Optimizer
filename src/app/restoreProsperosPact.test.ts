import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findShortestAllocationPath } from "../tree/pathAllocation";
import { importBuildGoalsFromPobXml } from "../tree/pobBuildImport";
import { trapResolution, type TrapChoice } from "../tree/prosperosPact";
import { parseSavedBuildExport, serializeSavedBuildExport } from "../tree/savedBuildTransfer";
import type { SavedBuild } from "../tree/savedBuilds";
import type { TreeGraph } from "../tree/types";
import { emptyAllocationPlanForStart } from "./allocationPlan";
import { createSavedBuildState } from "./buildWorkflow";
import { restoreProsperosPact, savedTrapResolution } from "./restoreProsperosPact";

const graph = JSON.parse(readFileSync("data/tree-graph.json", "utf8")) as TreeGraph;
const start = graph.classStarts.SIX;
const path = findShortestAllocationPath(graph, start, "27417")!;
const originalDate = "2026-12-18T13:00:00Z";
function save(treeVersion?: string): SavedBuild {
  return {
    id: "1", name: "Trap build", createdAt: originalDate, updatedAt: originalDate,
    state: createSavedBuildState({
      treeVersion, selectedClassStartId: "shadow", pathStartNodeId: start, nodeVisualScale: 3,
      buildGoalNodeIds: ["27417"], ascendancyAllocationNodeIds: [],
      allocationPlan: { ...emptyAllocationPlanForStart(start),
        committedNodePath: path.nodeIds, committedEdgeKeys: path.edgeKeys },
    }),
  };
}

describe("Prospero's Pact moved in 1.0.1", () => {
  it("restores the old goal, refunds its endpoint and leaves the saved route untouched", () => {
    const original = save();
    expect(savedTrapResolution(original, graph)).toBe("pact");
    const { state } = restoreProsperosPact(original, graph);
    expect(state.buildGoalNodeIds).toEqual(["9609"]);
    expect(state.allocationPlan.committedNodePath).toEqual(path.nodeIds.slice(0, -1));
    expect(state.allocationPlan.committedEdgeKeys).not.toContain(path.edgeKeys.at(-1));
    expect(original.state.buildGoalNodeIds).toEqual(["27417"]);
    expect(original.state.allocationPlan.committedNodePath).toContain("27417");
  });

  it("round trips an explicit snapshot and protects current builds, including both nodes", () => {
    const [current] = parseSavedBuildExport(serializeSavedBuildExport([save("1.0.1")]));
    expect(current.state.treeVersion).toBe("1.0.1");
    expect(savedTrapResolution(current, graph)).toBe("expert");
    const older = save();
    older.state.buildGoalNodeIds.push("9609");
    expect(savedTrapResolution(older, graph)).toBe("expert");
    expect(savedTrapResolution(save("0.5.5h"), graph)).toBe("expert");
  });

  it("uses saved score metadata before a rename date, and asks for genuinely unknown saves", () => {
    const build = { ...save(), updatedAt: "2026-12-27T00:00:00Z" };
    expect(savedTrapResolution(build, graph)).toBe("expert");
    expect(savedTrapResolution({ ...build, updatedAt: "" }, graph)).toBe("ask");
    build.state.allocationScore = { contextKey: "old", score: 1, pointCost: 10,
      scoreVersion: { treeVersion: "1.0.0", treeFingerprint: "old", scoringVersion: 1 } };
    expect(savedTrapResolution(build, graph)).toBe("pact");
    expect(restoreProsperosPact(build, graph).state.allocationScore).toBeUndefined();
  });

  it("distinguishes PoB patch versions and resolves ambiguous labels only in the active spec", () => {
    const read = (version: string, choice?: TrapChoice) => importBuildGoalsFromPobXml(
      `<PathOfBuilding2><Build className="Shadow"/><Tree activeSpec="2">
        <Spec treeVersion="1_0_1" nodes="9609"/>
        <Spec treeVersion="${version}" nodes="${path.nodeIds.join(",")}"/>
      </Tree></PathOfBuilding2>`, graph, choice);
    expect(read("1_0").trapNotable).toBe("ask");
    for (const imported of [read("1_0", "pact"), read("1_0_0"), read("1.0.0")]) {
      expect(imported.goalNodeIds).toContain("9609");
      expect(imported.goalNodeIds).not.toContain("27417");
      expect(imported.pobBasePassivePointCount).toBe(path.pointCost);
      expect(imported.missingNodeIds).toEqual([]);
    }
    for (const imported of [read("1_0", "expert"), read("1_0_1"), read("1.0.1", "pact")]) {
      expect(imported.goalNodeIds).toContain("27417");
      expect(imported.goalNodeIds).not.toContain("9609");
    }
    expect(trapResolution(graph, ["27417", "39192"], "1_0")).toBe("expert");
    expect(trapResolution(graph, ["27417", "18849"], "1_0")).toBe("pact");
  });
});
