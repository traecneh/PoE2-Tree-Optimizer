import { deflateSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClassStartOption } from "../tree/classStartAliases";
import type { TreeGraph } from "../tree/types";
import { importBuildGoalsFromPobXml } from "../tree/pobBuildImport";
import type { TravelAttributeSettings } from "../tree/travelAttributes";
import type { PobBuildImportStatus } from "../viewer/BuildGoalsPanel";
import { usePobImportWorkflow } from "./usePobImportWorkflow";
import type { WeaponSetAllocationNodeIds } from "./weaponSetAllocation";

describe("usePobImportWorkflow", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(["DOMParser", "fallback"])("reads the same frozen active-spec choices with %s", (parser) => {
    if (parser === "fallback") vi.stubGlobal("DOMParser", undefined);
    const graph = fixtureGraph();
    for (const id of ["30141", "27296", "17468", "14654", "59777", "58295"]) {
      graph.nodes[id] = { id, name: "Attribute", stats: ["+5 to any Attribute"], flags: { attribute: true, small: true }, position: { x: 0, y: 0 } };
    }
    const xml = readFileSync("src/tree/fixtures/pob-travel-attributes.xml", "utf8");
    expect(importBuildGoalsFromPobXml(xml, graph).travelAttributes).toEqual({ nodeOverrides: {
      "30141": "strength", "27296": "strength", "17468": "dexterity", "14654": "dexterity", "59777": "intelligence", "58295": "intelligence",
    } });
  });

  it("merges only explicit travel choices, preserves unspecified choices and defaults, and leaves them intact on empty or failed imports", () => {
    const graph = fixtureGraph();
    for (const id of ["102", "104", "105", "106", "107"]) {
      graph.nodes[id] = { id, name: "Attribute", stats: ["+5 to any Attribute"], flags: { attribute: true, small: true }, position: { x: 0, y: 0 } };
    }
    const initial: TravelAttributeSettings = { defaultAttribute: "strength", nodeOverrides: { "102": "strength", "106": "dexterity", "107": "unassigned" } };
    const code = (overrides: string) => encodePobXml(`<PathOfBuilding2><Tree><Spec nodes="100,101,102,104,105"><WeaponSet1 nodes="104"/><WeaponSet2 nodes="105"/>${overrides}</Spec></Tree></PathOfBuilding2>`);
    const { result } = renderHook(() => {
      const [travelAttributes, setTravelAttributes] = useState<TravelAttributeSettings | undefined>(initial);
      const [pobImportCode, setCode] = useState(code('<Overrides><AttributeOverride strNodes="104" dexNodes="102" intNodes="105"/></Overrides>'));
      const [pobImportStatus, setPobImportStatus] = useState<PobBuildImportStatus>({ kind: "idle" });
      const workflow = usePobImportWorkflow({ graph, classStartOptions: [], selectedClassStartOption: undefined,
        buildGoalNodeIds: [], setBuildGoalNodeIds: vi.fn(), pobImportCode, setTravelAttributes,
        setAscendancyAllocationNodeIds: vi.fn(), setWeaponSetAllocationNodeIds: vi.fn(),
        setPobImportStatus, applyClassStartOption: vi.fn(), clearOptimizedRouteState: vi.fn(),
      });
      return { ...workflow, travelAttributes, pobImportStatus, setCode };
    });
    act(() => result.current.importPobBuildGoals());
    const imported = result.current.travelAttributes;
    expect(imported).toEqual({ defaultAttribute: "strength", nodeOverrides: { "102": "dexterity", "104": "strength", "105": "intelligence", "106": "dexterity", "107": "unassigned" } });
    expect(result.current.pobImportStatus).toMatchObject({ kind: "success", details: { travelAttributeCounts: { strength: 1, dexterity: 1, intelligence: 1 } } });
    act(() => result.current.importPobBuildGoals());
    expect(result.current.travelAttributes).toEqual(imported);
    const beforeEmpty = result.current.travelAttributes;
    act(() => result.current.setCode(code("<Overrides/>")));
    act(() => result.current.importPobBuildGoals());
    expect(result.current.travelAttributes).toBe(beforeEmpty);
    expect(result.current.travelAttributes).toEqual(imported);
    expect(result.current.pobImportStatus).toMatchObject({ kind: "success", details: { travelAttributeCounts: undefined } });
    const beforeError = result.current.travelAttributes;
    act(() => result.current.setCode("bad code"));
    act(() => result.current.importPobBuildGoals());
    expect(result.current.travelAttributes).toBe(beforeError);
    expect(result.current.pobImportStatus).toMatchObject({ kind: "error" });
  });

  it("imports goals, ascendancy allocations, path start, and status together", () => {
    const graph = fixtureGraph();
    const rangerOption: ClassStartOption = {
      id: "ranger",
      label: "Ranger",
      className: "Ranger",
      rootClassId: "RANGER",
      nodeId: "100",
    };
    const amazonOption: ClassStartOption = {
      ...rangerOption,
      id: "ranger:amazon",
      label: "Ranger - Amazon",
      ascendancy: {
        id: "amazon",
        name: "Amazon",
        startNodeId: "200",
      },
    };
    const applyClassStartOption = vi.fn();
    const clearOptimizedRouteState = vi.fn();
    const pobImportCode = encodePobXml(`
      <PathOfBuilding2>
        <Build className="Ranger" ascendClassName="Amazon" />
        <Tree activeSpec="1">
          <Spec title="Active" nodes="100,101,102,103,104,105,201">
            <WeaponSet1 nodes="104" />
            <WeaponSet2 nodes="105" />
          </Spec>
        </Tree>
      </PathOfBuilding2>
    `);

    const { result } = renderHook(() => {
      const [buildGoalNodeIds, setBuildGoalNodeIds] = useState(["101"]);
      const [ascendancyNodeIds, setAscendancyAllocationNodeIds] = useState<string[]>([]);
      const [weaponSetAllocationNodeIds, setWeaponSetAllocationNodeIds] = useState<WeaponSetAllocationNodeIds>({ 1: [], 2: [] });
      const [weaponSetAttachmentNodeIds, setWeaponSetAttachmentNodeIds] = useState<string[]>([]);
      const [pobImportStatus, setPobImportStatus] = useState<PobBuildImportStatus>({ kind: "idle" });
      const workflow = usePobImportWorkflow({
        graph,
        classStartOptions: [rangerOption, amazonOption],
        selectedClassStartOption: rangerOption,
        buildGoalNodeIds,
        setBuildGoalNodeIds,
        pobImportCode,
        setAscendancyAllocationNodeIds,
        setWeaponSetAllocationNodeIds,
        setWeaponSetAttachmentNodeIds,
        setPobImportStatus,
        applyClassStartOption,
        clearOptimizedRouteState,
      });

      return {
        ...workflow,
        buildGoalNodeIds,
        ascendancyNodeIds,
        weaponSetAllocationNodeIds,
        weaponSetAttachmentNodeIds,
        pobImportStatus,
      };
    });

    act(() => {
      result.current.importPobBuildGoals();
    });

    expect(applyClassStartOption).toHaveBeenCalledWith(amazonOption);
    expect(clearOptimizedRouteState).toHaveBeenCalledTimes(1);
    expect(result.current.buildGoalNodeIds).toEqual(["101", "103"]);
    expect(result.current.ascendancyNodeIds).toEqual(["201"]);
    expect(result.current.weaponSetAllocationNodeIds).toEqual({ 1: ["104"], 2: ["105"] });
    expect(result.current.weaponSetAttachmentNodeIds).toEqual(["103"]);
    expect(result.current.pobImportStatus).toMatchObject({
      kind: "success",
      importedGoalCount: 1,
      alreadySelectedGoalCount: 1,
      pobBasePassivePointCount: 4,
      selectedAscendancyNodeCount: 1,
      selectedWeaponSet1NodeCount: 1,
      selectedWeaponSet2NodeCount: 1,
      missingNodeCount: 0,
      pathStart: {
        kind: "matched",
        label: "Ranger - Amazon",
        source: "metadata",
      },
    });
  });
});

function encodePobXml(xml: string): string {
  return deflateSync(xml).toString("base64").replaceAll("+", "-").replaceAll("/", "_");
}

function fixtureGraph(): TreeGraph {
  return {
    schemaVersion: 1,
    gameVersion: "pob-workflow-fixture",
    extractedAt: "2026-06-03T00:00:00.000Z",
    source: { kind: "fixture", path: "src/app/usePobImportWorkflow.test.ts" },
    nodes: {
      "100": {
        id: "100",
        name: "Ranger Start",
        stats: [],
        position: { x: 0, y: 0 },
        flags: { classStart: true },
      },
      "101": {
        id: "101",
        name: "Already Selected",
        stats: ["10% increased Damage"],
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
        name: "New Goal",
        stats: [],
        position: { x: 300, y: 0 },
        flags: { jewelSocket: true },
      },
      "104": {
        id: "104",
        name: "Weapon Set One",
        stats: ["5% increased Attack Speed"],
        position: { x: 400, y: 0 },
        flags: { small: true },
      },
      "105": {
        id: "105",
        name: "Weapon Set Two",
        stats: ["5% increased Cast Speed"],
        position: { x: 500, y: 0 },
        flags: { small: true },
      },
      "200": {
        id: "200",
        name: "Amazon Start",
        stats: [],
        position: { x: 10_000, y: 0 },
        flags: { ascendancy: true, classStart: true },
        ascendancy: {
          id: "amazon",
          name: "Amazon",
          className: "Ranger",
          disabled: false,
          startNode: true,
        },
      },
      "201": {
        id: "201",
        name: "Amazon Notable",
        stats: ["20% increased Ascendancy Power"],
        position: { x: 10_100, y: 0 },
        flags: { ascendancy: true, notable: true },
        ascendancy: {
          id: "amazon",
          name: "Amazon",
          className: "Ranger",
          disabled: false,
        },
      },
    },
    groups: {},
    edges: [
      { from: "100", to: "101" },
      { from: "101", to: "102" },
      { from: "102", to: "103" },
      { from: "103", to: "104" },
      { from: "103", to: "105" },
      { from: "200", to: "201" },
    ],
    classStarts: { RANGER: "100" },
    bounds: { minX: 0, maxX: 300, minY: 0, maxY: 0 },
  };
}
