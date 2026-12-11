import { deflateSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { importBuildGoalsFromPobCode, importBuildGoalsFromPobXml } from "./pobBuildImport";
import type { TreeGraph } from "./types";
import { applyTravelAttributes } from "./travelAttributes";
import { buildClassStartOptions } from "./classStartAliases";
import { filterVisibleTreeGraph } from "./treeVisibility";
import { ascendancyAllocatedPointCount, chooseAscendancyVariant, sanitizeAscendancyAllocationNodeIds } from "../app/ascendancyAllocation";

describe("PoB build import", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(["Duelist", "Shadow"])("imports %s passive variants at their physical node IDs", (className) => {
    const root = className === "Duelist" ? "DUELIST" : "SIX";
    const graph = { ...fixtureGraph(), gameVersion: "1.0.0", classStarts: { [root]: "100" },
      classPassiveOverrides: { [className]: {
        "101": { passiveId: "991", name: "Class Notable", stats: ["8% increased Attack Damage"], flags: { notable: true } },
      } },
    };
    const result = importBuildGoalsFromPobXml(`
      <PathOfBuilding2>
        <Build className="${className}" />
        <Tree><Spec treeVersion="1_0" nodes="100,991,101" /></Tree>
      </PathOfBuilding2>
    `, graph);
    expect(result).toMatchObject({ className, treeVersion: "1_0", allocatedNodeIds: ["100", "101"],
      goalNodeIds: ["101"], missingNodeIds: [], pobBasePassivePointCount: 1,
    });
  });

  it.each([
    ["19007", "52449", "Redblade"],
    ["19993", "40578", "Mutewind"],
    ["20051", "2349", "Brinerot"],
  ])("imports the active PoB spec's %s Warband", (effectId, notableId, warband) => {
    const graph = JSON.parse(readFileSync(new URL("../../data/tree-graph.json", import.meta.url), "utf8")) as TreeGraph;
    const ascendancy = buildClassStartOptions(graph).find(option => option.ascendancy?.id === "Duelist1")?.ascendancy;
    expect(ascendancy).toBeDefined();
    const code = encodePobXml(`
      <PathOfBuilding2>
        <Build className="Duelist" ascendClassName="Knight" />
        <Tree activeSpec="2">
          <Spec treeVersion="1_0" nodes="635,42459"><Overrides><VariantOverride nodeId="635" effectId="20051"/></Overrides></Spec>
          <Spec ascendancyInternalId="Duelist1" treeVersion="1_0" nodes="635,${notableId},42459">
            <Overrides><VariantOverride nodeId="635" effectId="${effectId}"/></Overrides>
          </Spec>
        </Tree>
      </PathOfBuilding2>
    `);
    const result = importBuildGoalsFromPobCode(code, graph);
    const allocated = sanitizeAscendancyAllocationNodeIds(result.ascendancyNodeIds, graph, ascendancy);
    expect(result).toMatchObject({ ascendClassName: "Master at Arms", missingNodeIds: [] });
    expect(new Set(allocated)).toEqual(new Set(["635", effectId, notableId, "42459"]));
    expect(ascendancyAllocatedPointCount(graph, ascendancy, allocated)).toBe(3);
    expect(graph.ascendancyChoices?.[effectId]?.name).toBe(warband);

    const visible = filterVisibleTreeGraph(graph, { selectedAscendancyId: "Duelist1", allocatedAscendancyNodeIds: allocated });
    const branch = Object.values(visible.nodes).filter(node => node.visibility?.unlockNodeId === effectId);
    expect(branch).toHaveLength(4);
    expect(visible.nodes[notableId]).toBeDefined();
    expect(visible.nodes["65349"]).toBeUndefined();

    const otherChoice = effectId === "19993" ? "20051" : "19993";
    const switched = chooseAscendancyVariant(graph, ascendancy, allocated, "635", otherChoice);
    expect(new Set(switched)).toEqual(new Set(["635", otherChoice, "42459"]));
    expect(ascendancyAllocatedPointCount(graph, ascendancy, switched)).toBe(2);
  });

  it("infers one early PoB Warband and clears conflicting branch allocations", () => {
    const graph = JSON.parse(readFileSync(new URL("../../data/tree-graph.json", import.meta.url), "utf8")) as TreeGraph;
    const ascendancy = buildClassStartOptions(graph).find(option => option.ascendancy?.id === "Duelist1")?.ascendancy;
    const importNodes = (nodes: string) => importBuildGoalsFromPobXml(`
      <PathOfBuilding2>
        <Build className="Duelist" ascendClassName="Master at Arms"/>
        <Tree><Spec treeVersion="1_0" nodes="${nodes}"/></Tree>
      </PathOfBuilding2>
    `, graph).ascendancyNodeIds;
    expect(importNodes("635,52449,42459")).toContain("19007");
    expect(sanitizeAscendancyAllocationNodeIds(importNodes("635,52449,40578,42459"), graph, ascendancy)).toEqual(["635", "42459"]);
    expect(sanitizeAscendancyAllocationNodeIds(importNodes("52449"), graph, ascendancy)).toEqual([]);
  });

  it("decodes a PoB build code and extracts eligible goals from the active tree spec", () => {
    const code = encodePobXml(`
      <PathOfBuilding2>
        <Build className="Huntress" ascendClassName="Amazon" />
        <Tree activeSpec="2">
          <Spec title="Ignored" nodes="101" />
          <Spec title="Active" nodes="100,101,102,103,999" />
        </Tree>
      </PathOfBuilding2>
    `);

    const result = importBuildGoalsFromPobCode(code, fixtureGraph());

    expect(result.activeSpecTitle).toBe("Active");
    expect(result.allocatedNodeIds).toEqual(["100", "101", "102", "103", "999"]);
    expect(result.goalNodeIds).toEqual(["101", "103"]);
    expect(result.ignoredNodeIds).toEqual(["100", "102"]);
    expect(result.ignoredNodeDetails).toEqual([
      { nodeId: "100", reason: "class-start" },
      { nodeId: "102", reason: "not-goalable" },
    ]);
    expect(result.missingNodeIds).toEqual(["999"]);
    expect(result.className).toBe("Huntress");
    expect(result.ascendClassName).toBe("Amazon");
  });

  it("ignores ascendancy and disconnected goalable nodes", () => {
    const result = importBuildGoalsFromPobXml(`
      <PathOfBuilding2>
        <Tree activeSpec="1">
          <Spec title="Active" nodes="101,105,201" />
        </Tree>
      </PathOfBuilding2>
    `, fixtureGraph());

    expect(result.goalNodeIds).toEqual(["101"]);
    expect(result.ignoredNodeIds).toEqual(["105", "201"]);
    expect(result.ignoredNodeDetails).toEqual([
      { nodeId: "105", reason: "not-main-tree" },
      { nodeId: "201", reason: "ascendancy" },
    ]);
  });

  it("excludes weapon set passives from imported build goals", () => {
    const result = importBuildGoalsFromPobXml(`
      <PathOfBuilding2>
        <Tree activeSpec="1">
          <Spec title="Active" nodes="100,101,102,103,104">
            <WeaponSet1 nodes="103" />
            <WeaponSet2 nodes="104" />
          </Spec>
        </Tree>
      </PathOfBuilding2>
    `, fixtureGraph());

    expect(result.allocatedNodeIds).toEqual(["100", "101", "102"]);
    expect(result.weaponSetNodeIds).toEqual(["103", "104"]);
    expect(result.goalNodeIds).toEqual(["101"]);
    expect(result.ignoredNodeIds).toEqual(["100", "102"]);
  });

  it("reports PoB-style passive point counts separately from raw imported nodes", () => {
    const result = importBuildGoalsFromPobXml(`
      <PathOfBuilding2>
        <Tree activeSpec="1">
          <Spec title="Active" nodes="100,101,102,103,104,105,200,201">
            <WeaponSet1 nodes="103,104" />
            <WeaponSet2 nodes="105" />
          </Spec>
        </Tree>
      </PathOfBuilding2>
    `, fixtureGraph());

    expect(result.allocatedNodeIds).toEqual(["100", "101", "102", "200", "201"]);
    expect(result.weaponSet1NodeIds).toEqual(["103", "104"]);
    expect(result.weaponSet2NodeIds).toEqual(["105"]);
    expect(result.ascendancyNodeIds).toEqual(["201"]);
    expect(result.pobBasePassivePointCount).toBe(4);
  });

  it("ignores goalable nodes outside the imported allocated component", () => {
    const result = importBuildGoalsFromPobXml(`
      <PathOfBuilding2>
        <Tree activeSpec="1">
          <Spec title="Active" nodes="100,101,106" />
        </Tree>
      </PathOfBuilding2>
    `, fixtureGraph());

    expect(result.goalNodeIds).toEqual(["101"]);
    expect(result.ignoredNodeIds).toEqual(["100", "106"]);
    expect(result.ignoredNodeDetails).toEqual([
      { nodeId: "100", reason: "class-start" },
      { nodeId: "106", reason: "not-connected" },
    ]);
  });

  it("falls back to the first spec when the saved active spec is not usable", () => {
    const result = importBuildGoalsFromPobXml(`
      <PathOfBuilding2>
        <Tree activeSpec="99">
          <Spec title="Fallback" nodes="100,101,102,103,104" />
        </Tree>
      </PathOfBuilding2>
    `, fixtureGraph());

    expect(result.activeSpecTitle).toBe("Fallback");
    expect(result.goalNodeIds).toEqual(["101", "103", "104"]);
  });

  it("extracts specs when DOMParser is not available", () => {
    vi.stubGlobal("DOMParser", undefined);

    const result = importBuildGoalsFromPobXml(`
      <PathOfBuilding2 className="Ranger" ascendClassName="Deadeye">
        <Tree activeSpec="2">
          <Spec title="Ignored" nodes="101" />
          <Spec title="Fallback Parser" nodes="100,101,102,103,104">
            <WeaponSet1 nodes="104" />
          </Spec>
        </Tree>
      </PathOfBuilding2>
    `, fixtureGraph());

    expect(result.activeSpecTitle).toBe("Fallback Parser");
    expect(result.allocatedNodeIds).toEqual(["100", "101", "102", "103"]);
    expect(result.weaponSetNodeIds).toEqual(["104"]);
    expect(result.goalNodeIds).toEqual(["101", "103"]);
    expect(result.className).toBe("Ranger");
    expect(result.ascendClassName).toBe("Deadeye");
  });

  it("rejects invalid build codes with a useful error", () => {
    expect(() => importBuildGoalsFromPobCode("not a pob code", fixtureGraph())).toThrow("Could not decode PoB build code.");
  });

  it("imports explicit choices from only the active spec, including weapon-set and saved unallocated choices", () => {
    const graph = travelFixtureGraph();
    const xml = readFileSync(new URL("./fixtures/pob-travel-attributes.xml", import.meta.url), "utf8");
    const result = importBuildGoalsFromPobCode(encodePobXml(xml), graph);
    expect(result.travelAttributes).toEqual({ nodeOverrides: {
      "30141": "strength", "27296": "strength", "17468": "dexterity", "14654": "dexterity",
      "59777": "intelligence", "58295": "intelligence",
    } });
    expect(result.weaponSet1NodeIds).toEqual(["14654"]);
    expect(result.weaponSet2NodeIds).toEqual(["58295"]);
    expect(result.goalNodeIds).toEqual(["101"]);
    expect(result.pobBasePassivePointCount).toBe(5);
    const resolved = applyTravelAttributes(graph, result.travelAttributes);
    expect(resolved.nodes["30141"].stats).toEqual(["+5 to Strength"]);
    expect(resolved.nodes["17468"].stats).toEqual(["+5 to Dexterity"]);
    expect(resolved.nodes["59777"].stats).toEqual(["+5 to Intelligence"]);
    expect(graph.nodes["30141"].stats).toEqual(["+5 to any Attribute"]);
    expect(resolved.edges).toBe(graph.edges);
  });

  it.each(["", "<Overrides/>", '<Overrides><AttributeOverride strNodes="" dexNodes="" intNodes=""/></Overrides>'])(
    "does not infer a travel default or choices from missing/empty overrides: %s", (overrides) => {
      const result = importBuildGoalsFromPobXml(`<PathOfBuilding2><Tree><Spec nodes="100,101,30141">${overrides}</Spec></Tree></PathOfBuilding2>`, travelFixtureGraph());
      expect(result.travelAttributes).toBeUndefined();
    },
  );

  it("filters stale IDs, non-travel nodes and malformed tokens without guessing from partial numbers", () => {
    const graph = travelFixtureGraph();
    const xml = `<PathOfBuilding2><Tree><Spec nodes="100,101">
      <AttributeOverride strNodes="17468"/>
      <Other><AttributeOverride dexNodes="59777"/></Other>
      <Overrides><AttributeOverride strNodes="100,101,102,103,104,201,999999,30141x,-17468,58295.0,__proto__,30141,30141" dexNodes=" 17468 " /></Overrides>
    </Spec></Tree></PathOfBuilding2>`;
    expect(importBuildGoalsFromPobXml(xml, graph).travelAttributes).toEqual({ nodeOverrides: { "30141": "strength", "17468": "dexterity" } });
  });

  it("matches PoB's last-applied choice if a node appears in multiple lists or records", () => {
    const xml = `<PathOfBuilding2><Tree><Spec nodes="100,30141,17468"><Overrides>
      <AttributeOverride strNodes="30141,17468" dexNodes="30141" intNodes="30141"/>
      <AttributeOverride strNodes="17468" dexNodes="17468"/>
    </Overrides></Spec></Tree></PathOfBuilding2>`;
    expect(importBuildGoalsFromPobXml(xml, travelFixtureGraph()).travelAttributes).toEqual({ nodeOverrides: { "30141": "intelligence", "17468": "dexterity" } });
  });
});

function travelFixtureGraph(): TreeGraph {
  const graph = fixtureGraph();
  for (const id of ["30141", "27296", "17468", "14654", "59777", "58295"]) {
    graph.nodes[id] = { id, name: "Attribute", stats: ["+5 to any Attribute"], flags: { small: true, attribute: true }, position: { x: 0, y: 0 } };
  }
  return graph;
}

function encodePobXml(xml: string): string {
  return deflateSync(xml).toString("base64").replaceAll("+", "-").replaceAll("/", "_");
}

function fixtureGraph(): TreeGraph {
  return {
    schemaVersion: 1,
    gameVersion: "pob-fixture",
    extractedAt: "2026-05-26T00:00:00.000Z",
    source: { kind: "fixture", path: "src/tree/pobBuildImport.test.ts" },
    nodes: {
      "100": {
        id: "100",
        name: "Start",
        stats: [],
        position: { x: 0, y: 0 },
        flags: { classStart: true },
      },
      "101": {
        id: "101",
        name: "Required Notable",
        stats: ["20% increased Damage"],
        position: { x: 100, y: 0 },
        flags: { notable: true },
      },
      "102": {
        id: "102",
        name: "Pathing",
        stats: ["5% increased Damage"],
        position: { x: 200, y: 0 },
        flags: { small: true },
      },
      "103": {
        id: "103",
        name: "Jewel Socket",
        stats: [],
        position: { x: 300, y: 0 },
        flags: { jewelSocket: true },
      },
      "104": {
        id: "104",
        name: "Required Keystone",
        stats: ["A defining rule"],
        position: { x: 400, y: 0 },
        flags: { keystone: true },
      },
      "105": {
        id: "105",
        name: "Disconnected Notable",
        stats: ["20% increased Nothing"],
        position: { x: 500, y: 0 },
        flags: { notable: true },
      },
      "106": {
        id: "106",
        name: "Allocated But Unlinked Notable",
        stats: ["20% increased Imported Noise"],
        position: { x: 600, y: 0 },
        flags: { notable: true },
      },
      "107": {
        id: "107",
        name: "Unallocated Connector",
        stats: ["5% increased Imported Noise"],
        position: { x: 500, y: 0 },
        flags: { small: true },
      },
      "200": {
        id: "200",
        name: "Ascendancy Start",
        stats: [],
        position: { x: 10_000, y: 0 },
        flags: { classStart: true },
      },
      "201": {
        id: "201",
        name: "Ascendancy Notable",
        stats: ["20% increased Ascendancy Power"],
        position: { x: 10_100, y: 0 },
        flags: { notable: true, ascendancy: true },
      },
    },
    groups: {},
    edges: [
      { from: "100", to: "101" },
      { from: "101", to: "102" },
      { from: "102", to: "103" },
      { from: "103", to: "104" },
      { from: "104", to: "107" },
      { from: "107", to: "106" },
      { from: "100", to: "200" },
      { from: "200", to: "201" },
    ],
    classStarts: { Test: "100" },
    bounds: { minX: 0, maxX: 400, minY: 0, maxY: 0 },
  };
}
