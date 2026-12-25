import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ascendancyAllocatedPointCount, chooseAscendancyVariant } from "../app/ascendancyAllocation";
import { emptyAllocationPlanForStart, importedJewelAllocation, pruneAllocationBranch, reconcileAllocationStarts } from "../app/allocationPlan";
import { splitPersonalityStarts, type SplitPersonality } from "./splitPersonality";
import { optimizeBuildGoals, type BuildGoalsOptimizeRequest } from "./buildGoalsOptimizer";
import { buildClassStartOptions } from "./classStartAliases";
import { passivePointLimit, countMainPassivePoints } from "./passivePointBudget";
import { isAllocatableTreeEdge, treeEdgeKey } from "./pathAllocation";
import { availableMainPointLimit } from "./allocationConstraints";
import { importBuildGoalsFromPobXml } from "./pobBuildImport";
import type { TreeGraph } from "./types";
import { runOptimizerRequest } from "./weightedBuildGoalsOptimizer";

const graph = JSON.parse(readFileSync(new URL("../../data/tree-graph.json", import.meta.url), "utf8")) as TreeGraph;
const edges = new Set(graph.edges.map(edge => treeEdgeKey(edge.from, edge.to)));
const { RANGER, WITCH, MARAUDER } = graph.classStarts;
const pathfinder = buildClassStartOptions(graph).find(option => option.ascendancy?.id === "Ranger3")!.ascendancy;
const base: BuildGoalsOptimizeRequest = { graph, rootNodeId: RANGER, baseNodeIds: [RANGER],
  baseEdgeKeys: [], mode: "shortest", goalNodeIds: ["35987", "2254"] };
const visibility = (...ids: string[]) => ({ selectedAscendancyId: "Ranger3", allocatedAscendancyNodeIds: ids });

describe("Split Personality", () => {
  const socketId = "60735";
  const jewel: SplitPersonality = { socketId, classId: "WITCH" };
  const socket = optimizeBuildGoals({ ...base, goalNodeIds: ["35987", socketId] });
  const equipped = { ...base, baseNodeIds: socket.orderedNodeIds, baseEdgeKeys: socket.totalEdgeKeys, splitPersonality: jewel };

  it("charges for the connector and socket, never the second start", () => {
    expect(socket.pointCost).toBe(13);
    const route = optimizeBuildGoals(equipped);
    expect(route.pointCost).toBe(5);
    expect(countMainPassivePoints(graph, route.totalNodeIds)).toBe(18);
    expect(route.totalEdgeKeys.every(key => edges.has(key))).toBe(true);
    const focus = runOptimizerRequest({ ...equipped, mode: "weighted", preferences: [{ id: "life", weight: 1 }],
      pointBudgetMode: "all-available" }, undefined, { maxIterations: 0 });
    expect(focus.weighted).toMatchObject({ baselinePointCost: 5, maxPointCost: 110, totalPointLimit: 123 });
  });

  it("supports all six rolls, including a duplicate of the primary start", () => {
    for (const classId of Object.keys(splitPersonalityStarts) as SplitPersonality["classId"][]) {
      const route = optimizeBuildGoals({ ...equipped, splitPersonality: { socketId, classId } });
      expect(route.status).toBe("success");
      expect(route.totalNodeIds.filter(id => id === graph.classStarts[classId])).toHaveLength(1);
    }
  });

  it("supports three distinct starts and deduplicates the same start from both sources", () => {
    const active = { ...equipped, visibility: visibility("12183", "16433", "57253"), goalNodeIds: ["2254", "5710"] };
    const route = optimizeBuildGoals(active);
    expect(route.pointCost).toBe(10);
    expect(route.totalNodeIds).toEqual(expect.arrayContaining([RANGER, WITCH, MARAUDER]));
    const duplicate = optimizeBuildGoals({ ...equipped, visibility: visibility("12183", "16433", "12795") });
    expect(duplicate.pointCost).toBe(5);
    expect(duplicate.totalNodeIds.filter(id => id === WITCH)).toHaveLength(1);
    const withoutJewel = reconcileAllocationStarts({ ...emptyAllocationPlanForStart(RANGER),
      committedNodePath: route.orderedNodeIds, committedEdgeKeys: route.totalEdgeKeys }, graph, RANGER, MARAUDER);
    expect(withoutJewel.committedNodePath).toEqual(expect.arrayContaining(["5710", "35987", socketId]));
    expect(withoutJewel.committedNodePath).not.toContain("2254");
  });

  it("rejects missing, fake and self-powered jewel sockets", () => {
    expect(optimizeBuildGoals({ ...base, splitPersonality: jewel }).status).toBe("error");
    expect(optimizeBuildGoals({ ...equipped, splitPersonality: { ...jewel, socketId: "35987" } }).status).toBe("error");
    const circular = optimizeBuildGoals({ ...equipped, rootNodeId: WITCH, baseNodeIds: [WITCH, ...socket.totalNodeIds],
      splitPersonality: { socketId, classId: "RANGER" } });
    expect(circular.status).toBe("error");
    expect(circular.message).toContain("without the jewel");
  });

  it("pins only the socket connector from an active PoB spec and honors selected item variants", () => {
    const xml = `<PathOfBuilding2><Build className="Ranger"/><Tree activeSpec="2">
      <Spec nodes="1"/><Spec treeVersion="1_0" nodes="${socket.totalNodeIds.join(",")}">
      <Sockets><Socket nodeId="${socketId}" itemId="7"/></Sockets></Spec></Tree>
      <Items><Item id="7">Rarity: UNIQUE
Split Personality
Ruby
Selected Variant: 4
{variant:4}Can Allocate Passive Skills from the Sorceress&apos;s starting point
{variant:6}Can Allocate Passive Skills from the Warrior's starting point
</Item></Items></PathOfBuilding2>`;
    const imported = importBuildGoalsFromPobXml(xml, graph);
    expect(imported.splitPersonality).toEqual(jewel);
    expect(importBuildGoalsFromPobXml(xml.replace('activeSpec="2"', 'activeSpec="1"'), graph).splitPersonality).toBeUndefined();
    const plan = importedJewelAllocation(graph, RANGER, undefined, imported.allocatedNodeIds, jewel)!;
    expect(plan.committedNodePath).toEqual(expect.arrayContaining([socketId, WITCH, RANGER]));
    expect(plan.committedEdgeKeys.every(key => edges.has(key))).toBe(true);
  });
});

describe("Path Seeker on the Steam tree", () => {
  it.each([["12795", WITCH], ["57253", MARAUDER]])(
    "imports the 1.0.1 option %s as one free choice, including mixed-format PoB exports", (id, start) => {
      const spec = (nodes: string, effect?: string) => importBuildGoalsFromPobXml(
        `<PathOfBuilding2><Build className="Ranger" ascendClassName="Pathfinder"/>
        <Tree><Spec treeVersion="1_0" ascendancyInternalId="Ranger3" nodes="${nodes}">
        ${effect ? `<Overrides><VariantOverride nodeId="16433" effectId="${effect}"/></Overrides>` : ""}
        </Spec></Tree></PathOfBuilding2>`, graph);
      const other = id === "12795" ? "57253" : "12795";
      for (const imported of [spec(`${id},12183,16433,36676`), spec(`12183,16433,${id},36676`, id),
        spec(`12183,16433,${other},36676`, id)]) {
        expect(imported.missingNodeIds).toEqual([]);
        expect(imported.pobBasePassivePointCount).toBe(0);
        expect(imported.ascendancyNodeIds).toEqual(["12183", "16433", "36676", id]);
        expect(ascendancyAllocatedPointCount(graph, pathfinder, imported.ascendancyNodeIds)).toBe(3);
        const request = { ...base, visibility: visibility(...imported.ascendancyNodeIds),
          goalNodeIds: ["35987", start === WITCH ? "2254" : "5710"] };
        expect(passivePointLimit(request)).toBe(129);
        expect(optimizeBuildGoals(request).totalNodeIds).toEqual(expect.arrayContaining([RANGER, start]));
      }
      expect(spec(`12183,${id}`).ascendancyNodeIds).toEqual(["12183"]);
    },
  );

  it.each([["12795", WITCH, "2254"], ["57253", MARAUDER, "5710"]])(
    "uses both starts with choice %s in shortest and Build Focus", (choice, start, goal) => {
      const picked = chooseAscendancyVariant(graph, pathfinder, [], "16433", choice);
      const imported = importBuildGoalsFromPobXml(`<PathOfBuilding2><Build className="Ranger" ascendClassName="Pathfinder"/>
        <Tree><Spec treeVersion="1_0" ascendancyInternalId="Ranger3" nodes="12183,16433">
        <Overrides><VariantOverride nodeId="16433" effectId="${choice}"/></Overrides></Spec></Tree></PathOfBuilding2>`, graph);
      expect(new Set(imported.ascendancyNodeIds)).toEqual(new Set(picked));
      expect(ascendancyAllocatedPointCount(graph, pathfinder, picked)).toBe(2);
      const request = { ...base, goalNodeIds: ["35987", goal] };
      expect(optimizeBuildGoals(request).pointCost).toBe(24);
      const active = { ...request, visibility: visibility(...picked) };
      const result = optimizeBuildGoals(active);
      expect(result.pointCost).toBe(10);
      expect(result.totalNodeIds).toEqual(expect.arrayContaining([RANGER, start]));
      expect(result.totalEdgeKeys.every(key => edges.has(key))).toBe(true);
      expect(countMainPassivePoints(graph, result.totalNodeIds)).toBe(10);
      const pruned = pruneAllocationBranch(graph, result.orderedNodeIds, result.totalEdgeKeys, "35987");
      expect(pruned).not.toContain("35987");
      expect(pruned).toContain(goal);
      const weighted = runOptimizerRequest({ ...active, mode: "weighted", pointBudgetMode: "all-available",
        preferences: [{ id: "life", weight: 1 }] }, undefined, { maxIterations: 0 });
      expect(weighted.weighted).toMatchObject({ baselinePointCost: 10, maxPointCost: 128, basePointCost: 0 });
      const reset = reconcileAllocationStarts({ ...emptyAllocationPlanForStart(RANGER),
        committedNodePath: result.orderedNodeIds, committedEdgeKeys: result.totalEdgeKeys }, graph, RANGER);
      expect(reset.committedNodePath).toContain("35987");
      expect(reset.committedNodePath).not.toContain(goal);
      expect(countMainPassivePoints(graph, reset.committedNodePath)).toBe(5);
    });

  it("counts both small passives separately, rejects unearned roots and respects lower caps", () => {
    expect(passivePointLimit(base)).toBe(123);
    expect(passivePointLimit({ ...base, visibility: visibility("12183") })).toBe(124);
    expect(passivePointLimit({ ...base, visibility: visibility("12183", "16433", "12795", "36676") })).toBe(129);
    expect(optimizeBuildGoals({ ...base, baseNodeIds: [RANGER, WITCH] }).status).toBe("error");
    expect(optimizeBuildGoals({ ...base, visibility: visibility("16433", "12795") }).status).toBe("error");
    expect(optimizeBuildGoals({ ...base, visibility: visibility("12183", "16433", "12795"), totalPointLimit: 9 }).status).not.toBe("success");
  });

  it("accepts the 128th point, rejects a 129th and reserves the larger weapon set", () => {
    const nodes = new Set([RANGER, WITCH]);
    const links: string[] = [];
    const edges = graph.edges.filter(edge => isAllocatableTreeEdge(graph, edge));
    for (const id of nodes) {
      if (nodes.size >= 131) break;
      for (const edge of edges) {
        const next = edge.from === id ? edge.to : edge.to === id ? edge.from : undefined;
        if (!next || nodes.has(next)) continue;
        const node = graph.nodes[next];
        if (node.flags.classStart || node.flags.ascendancy || node.flags.mastery || node.visibility) continue;
        nodes.add(next);
        links.push(treeEdgeKey(id, next));
      }
    }
    const active = { ...base, visibility: visibility("12183", "16433", "12795"), totalPointLimit: 128 };
    const addOne = (spent: number) => optimizeBuildGoals({ ...active, baseNodeIds: [...nodes].slice(0, spent + 2),
      baseEdgeKeys: links.slice(0, spent), goalNodeIds: [[...nodes][spent + 2]] });
    expect(addOne(127)).toMatchObject({ status: "success", pointCost: 1 });
    expect(addOne(128).message).toContain("only 0 remain");
    expect(availableMainPointLimit({ ...active, weaponSets: {
      allocations: { 1: ["a", "b", "c"], 2: ["d"] }, attachmentNodeIds: [],
    } })).toBe(125);
  });
});
