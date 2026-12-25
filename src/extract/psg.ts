import type {
  TreeAscendancyChoice,
  TreeEdge,
  TreeGraph,
  TreeGroup,
  TreeNode,
  TreeNodeAscendancy,
  TreeNodeMasteryEffect,
  TreeNodeVisibility,
  TreePassiveOverrides,
} from "../tree/types";
import { POE2_ORBIT_RADII } from "../tree/orbits";
import { passiveIconAssetKey } from "../tree/passiveIconAssets";
import type { StatDescriptionFormatter } from "./statDescriptions";

export type ParsedPassiveSkillGraph = {
  version: 3;
  type: number;
  orbits: number[];
  rootNodeIds: number[];
  groups: ParsedPassiveSkillGroup[];
};

export type ParsedPassiveSkillGroup = {
  id: string;
  position: { x: number; y: number };
  groupAssociationKey: number;
  groupBackgroundOverride: number;
  isJewelPositionReference: boolean;
  nodes: ParsedPassiveSkillNode[];
};

export type ParsedPassiveSkillNode = {
  id: number;
  orbit: number;
  orbitIndex: number;
  connections: ParsedPassiveSkillConnection[];
};

export type ParsedPassiveSkillConnection = {
  nodeId: number;
  orbit: number;
};

export type Poe2PassiveSkillRow = {
  _index?: number;
  Id?: string;
  Name?: string;
  Icon_DDSFile?: string;
  Stats?: unknown[];
  Stat1Value?: number;
  Stat2Value?: number;
  Stat3Value?: number;
  Stat4Value?: number;
  Stat5Value?: number;
  Stat6Value?: number;
  Stat7Value?: number;
  PassiveSkillGraphId?: number | string | null;
  IsKeystone?: boolean;
  IsNotable?: boolean;
  IsJewelSocket?: boolean;
  Ascendancy?: number | string | null;
  IsAscendancyStartingNode?: boolean;
  IsAttribute?: boolean;
  IsJustIcon?: boolean;
  FlavourText?: string;
  ReminderStrings?: unknown[];
  SkillPointsGranted?: number;
  IsMultipleChoice?: boolean;
  IsMultipleChoiceOption?: boolean;
  PassiveSkillBuffs?: unknown[];
  SkillType?: number | string | null;
  GrantedSkill?: number | string | null;
  WeaponPointsGranted?: number;
  IsFree?: boolean;
  VisibleForAscendancy?: number | string | null;
  UnlockedBy?: number[];
  VariantType?: number | null;
  MasteryGroup?: number | string | null;
  NodeFrameArt?: unknown;
};

export type Poe2ClassPassiveOverrideRow = {
  CharacterToOverrideFor?: number;
  SkillToOverride?: number;
  Override?: number;
};

export type Poe2AscendancyPassiveOverrideRow = {
  AscendancyToOverrideFor?: number;
  SkillToOverride?: number;
  Override?: number;
};

export type Poe2PassiveSkillMasteryGroupRow = {
  _index?: number;
  Id?: string;
  MasteryEffects?: unknown[];
};

export type Poe2PassiveSkillMasteryEffectRow = {
  _index?: number;
  Id?: string;
  Stats?: unknown[];
  Stat1Value?: number;
  Stat2Value?: number;
  Stat3Value?: number;
};

export type Poe2AscendancyRow = {
  _index?: number;
  Id?: string;
  Name?: string;
  Disabled?: boolean;
};

export type Poe2SkillGemRow = {
  _index?: number;
  BaseItemType?: number | string | null;
  GemEffects?: unknown[];
};

export type Poe2BaseItemTypeRow = {
  _index?: number;
  Name?: string;
};

export type Poe2GemEffectRow = {
  _index?: number;
  GrantedEffect?: number | string | null;
  AdditionalGrantedEffects?: unknown[];
};

export type Poe2GrantedEffectRow = {
  _index?: number;
  Id?: string;
  ActiveSkill?: number | string | null;
  StatSet?: number | string | null;
  AdditionalStatSets?: unknown[];
};

export type Poe2ActiveSkillRow = {
  _index?: number;
  Id?: string;
  DisplayedName?: string;
  Description?: string;
  WebsiteDescription?: string;
  ShortDescription?: string;
  GrantedEffect?: number | string | null;
  StatDescription?: string;
  StatDescriptionType?: number | string | null;
};

export type Poe2GrantedEffectStatSetRow = {
  _index?: number;
  Id?: string;
  ImplicitStats?: unknown[];
  ConstantStats?: unknown[];
  ConstantStatsValues?: unknown[];
};

type GrantedPassiveSkill = {
  effect: Poe2GrantedEffectRow;
  name?: string;
};

type StatSource = {
  Stats?: unknown[];
  Stat1Value?: number;
  Stat2Value?: number;
  Stat3Value?: number;
  Stat4Value?: number;
  Stat5Value?: number;
  Stat6Value?: number;
  Stat7Value?: number;
};

const gatedPassiveUnlockNodeNamesByAscendancyId = new Map<string, string>([
  ["Druid1", "The Unseen Path"],
]);

export function parsePassiveSkillGraph(bytes: Uint8Array): ParsedPassiveSkillGraph {
  const reader = new BinaryReader(bytes);
  const version = reader.readU8();
  if (version !== 3) {
    throw new Error(`Unsupported passive skill graph version: ${version}`);
  }

  const type = reader.readU8();
  const orbitCount = reader.readU8();
  const orbits = Array.from({ length: orbitCount }, () => reader.readU8());
  const rootNodeCount = reader.readU32();
  const rootNodeIds = Array.from({ length: rootNodeCount }, () => {
    const rootNodeId = reader.readU32();
    reader.skip(4);
    return rootNodeId;
  });
  const groupCount = reader.readU32();
  const groups = Array.from({ length: groupCount }, (_, groupIndex) => readGroup(reader, groupIndex));

  if (!reader.done) {
    throw new Error(`Passive skill graph has ${reader.remainingBytes} unread bytes`);
  }

  return { version, type, orbits, rootNodeIds, groups };
}

export function normalizePoe2PassiveTreeData(input: {
  gameVersion: string;
  sourcePath: string;
  graph: ParsedPassiveSkillGraph;
  passiveSkills: Poe2PassiveSkillRow[];
  passiveSkillVariants?: { Type: number; Variant: number }[];
  masteryGroups?: Poe2PassiveSkillMasteryGroupRow[];
  masteryEffects?: Poe2PassiveSkillMasteryEffectRow[];
  ascendancies?: Poe2AscendancyRow[];
  characters?: { _index?: number; Name?: string }[];
  classPassiveOverrides?: Poe2ClassPassiveOverrideRow[];
  ascendancyPassiveOverrides?: Poe2AscendancyPassiveOverrideRow[];
  skillGems?: Poe2SkillGemRow[];
  baseItemTypes?: Poe2BaseItemTypeRow[];
  gemEffects?: Poe2GemEffectRow[];
  grantedEffects?: Poe2GrantedEffectRow[];
  activeSkills?: Poe2ActiveSkillRow[];
  grantedEffectStatSets?: Poe2GrantedEffectStatSetRow[];
  statFormatter?: StatDescriptionFormatter;
  grantedSkillStatFormatter?: StatDescriptionFormatter;
}): TreeGraph {
  const skillsByGraphId = new Map<string, Poe2PassiveSkillRow>();
  for (const row of input.passiveSkills) {
    if (row.PassiveSkillGraphId !== undefined && row.PassiveSkillGraphId !== null) {
      skillsByGraphId.set(String(row.PassiveSkillGraphId), row);
    }
  }
  const masteryGroupsByIndex = indexRows(input.masteryGroups ?? []);
  const masteryEffectsByIndex = indexRows(input.masteryEffects ?? []);
  const ascendanciesByIndex = indexRows(input.ascendancies ?? []);
  const visibilityUnlocksByAscendancyIndex = buildVisibilityUnlocksByAscendancyIndex(
    input.passiveSkills,
    ascendanciesByIndex,
  );
  const grantedEffectsBySkillGemIndex = indexGrantedSkills(
    input.skillGems ?? [],
    input.gemEffects ?? [],
    input.grantedEffects ?? [],
    input.baseItemTypes ?? [],
  );
  const activeSkillsByIndex = indexRows(input.activeSkills ?? []);
  const activeSkillsByGrantedEffectId = indexActiveSkillsByGrantedEffectId(input.activeSkills ?? []);
  const grantedEffectStatSetsByIndex = indexRows(input.grantedEffectStatSets ?? []);

  const rootNodeIds = new Set(input.graph.rootNodeIds.map(String));
  const nodes: TreeGraph["nodes"] = {};
  const groups: TreeGraph["groups"] = {};
  const edges: TreeEdge[] = [];
  const nodeLocations = new Map<string, [ParsedPassiveSkillNode, ParsedPassiveSkillGroup]>();
  const makeNode = (ref: ParsedPassiveSkillNode, group: ParsedPassiveSkillGroup, skill?: Poe2PassiveSkillRow) =>
    normalizeNodeRef(ref, group, input.graph.orbits, rootNodeIds, skill, input.statFormatter,
      masteryGroupsByIndex, masteryEffectsByIndex, ascendanciesByIndex, visibilityUnlocksByAscendancyIndex,
      grantedEffectsBySkillGemIndex, activeSkillsByIndex, activeSkillsByGrantedEffectId, grantedEffectStatSetsByIndex,
      input.grantedSkillStatFormatter ?? input.statFormatter);

  for (const group of input.graph.groups) {
    const treeGroup: TreeGroup = {
      id: group.id,
      position: group.position,
      nodeIds: group.nodes.map((node) => String(node.id)),
    };
    groups[treeGroup.id] = treeGroup;

    for (const nodeRef of group.nodes) {
      const skill = skillsByGraphId.get(String(nodeRef.id));
      if (isRemovedIconOnlyPassive(skill)) continue;
      const node = makeNode(nodeRef, group, skill);
      nodeLocations.set(node.id, [nodeRef, group]);
      nodes[node.id] = node;
      for (const connection of nodeRef.connections) {
        edges.push({ from: node.id, to: String(connection.nodeId), connectionOrbit: connection.orbit });
      }
    }
  }

  const normalizedEdges = dedupeEdges(edges);
  const passiveRows = indexRows(input.passiveSkills);
  const characters = indexRows(input.characters ?? []);
  const ascendancyChoices: Record<string, TreeAscendancyChoice> = {};
  const classStarts = buildClassStarts(input.graph.rootNodeIds, skillsByGraphId);
  const pathSeeker = input.passiveSkills.find(row => row.Id === "AscendancyRanger3Notable8_Choice_");
  if (pathSeeker?.PassiveSkillGraphId != null && nodes[pathSeeker.PassiveSkillGraphId]) {
    const parentNodeId = String(pathSeeker.PassiveSkillGraphId);
    // 1.0.1 moved the two variants onto the graph. Keep a single choice on
    // the parent, with the original option IDs for builds and PoB imports.
    const neighbors = (id: string) => normalizedEdges.flatMap(edge =>
      edge.from === id ? [edge.to] : edge.to === id ? [edge.from] : []);
    const options = new Map<string, Poe2PassiveSkillRow>();
    if (pathSeeker.VariantType != null) {
      for (const variant of input.passiveSkillVariants ?? []) {
        if (variant.Type !== pathSeeker.VariantType) continue;
        const row = passiveRows.get(String(variant.Variant));
        if (row?.PassiveSkillGraphId != null) options.set(String(row.PassiveSkillGraphId), row);
      }
    }
    if (pathSeeker.IsMultipleChoice) {
      for (const id of neighbors(parentNodeId)) {
        const row = skillsByGraphId.get(id);
        if (row?.IsMultipleChoiceOption && nodes[id]) options.set(id, row);
      }
    }
    for (const [id, row] of options) {
      if (!row.Name || row.Ascendancy !== pathSeeker.Ascendancy || !isPositiveNumber(row.SkillPointsGranted)) continue;
      // display_can_take_character_start_point uses the original class indices.
      const startClassId = row.Stat1Value === 1 ? "MARAUDER" : row.Stat1Value === 3 ? "WITCH" : undefined;
      if (!startClassId) continue;
      if (nodes[id]) {
        // The option also links to both first passives at the other start.
        // Routing from that class root replaces exactly those connections.
        const exits = neighbors(id).filter(next => next !== parentNodeId);
        const starts = neighbors(classStarts[startClassId]).filter(next => !nodes[next]?.flags.ascendancy);
        if (exits.length !== starts.length || exits.some(next => !starts.includes(next))) {
          throw new Error(`Unexpected Path Seeker connections for ${row.Name}`);
        }
        delete nodes[id];
      }
      ascendancyChoices[id] = {
        parentNodeId, name: row.Name, startClassId, passivePointsGranted: row.SkillPointsGranted,
        stats: [`Can allocate passives from the ${startClassId === "WITCH" ? "Sorceress" : "Warrior"} start`, `+${row.SkillPointsGranted} Passive Skill Points`],
      };
    }
  }
  const filteredGraph = filterDisconnectedNonStartNodes(nodes, groups, normalizedEdges);
  const warbandParent = input.passiveSkills.find(row => row.Id === "AscendancyDuelist1StyleSelection2");
  if (warbandParent?.VariantType != null && warbandParent.PassiveSkillGraphId != null) {
    const parentNodeId = String(warbandParent.PassiveSkillGraphId);
    const parent = filteredGraph.nodes[parentNodeId];
    const location = nodeLocations.get(parentNodeId);
    if (parent?.ascendancy && location) {
      const { id, name, className } = parent.ascendancy;
      const choiceIdsByRow = new Map<number, string>();
      for (const variant of input.passiveSkillVariants ?? []) {
        if (variant.Type !== warbandParent.VariantType) continue;
        const row = passiveRows.get(String(variant.Variant));
        if (row?.PassiveSkillGraphId == null || !row.Name || row.Ascendancy !== warbandParent.Ascendancy) continue;
        const choiceId = String(row.PassiveSkillGraphId);
        choiceIdsByRow.set(variant.Variant, choiceId);
        ascendancyChoices[choiceId] = { parentNodeId, name: row.Name, stats: makeNode(...location, row).stats };
      }
      if (choiceIdsByRow.size) {
        for (const row of input.passiveSkills) {
          if (row.Ascendancy !== warbandParent.Ascendancy || row.PassiveSkillGraphId == null) continue;
          const node = filteredGraph.nodes[String(row.PassiveSkillGraphId)];
          if (!node) continue;
          const unlockNodeId = row.UnlockedBy?.length === 1 ? choiceIdsByRow.get(row.UnlockedBy[0]) : undefined;
          if (unlockNodeId) {
            node.visibility = {
              requiredAscendancy: { id, name, className },
              unlockNodeId,
              unlockNodeName: ascendancyChoices[unlockNodeId].name,
            };
          }
          if (row.Id?.startsWith("AscendancyDuelist1BlankNotable")) {
            node.ascendancyChoicePlaceholderFor = parentNodeId;
          }
        }
      }
    }
  }
  function passiveOverrides(rows: { owner?: string; SkillToOverride?: number; Override?: number }[]) {
    const overrides: TreePassiveOverrides = {};
    for (const { owner, SkillToOverride, Override } of rows) {
      const anchor = passiveRows.get(String(SkillToOverride))?.PassiveSkillGraphId;
      const replacement = passiveRows.get(String(Override));
      const replacementId = replacement?.PassiveSkillGraphId;
      const anchorId = String(anchor);
      const location = nodeLocations.get(anchorId);
      if (!owner || !location || !filteredGraph.nodes[anchorId] || replacementId == null) continue;
      const { name, stats, flags, art, masteryEffects } = makeNode(...location, replacement);
      (overrides[owner] ??= {})[anchorId] = { passiveId: String(replacementId), name, stats, flags, art, masteryEffects };
    }
    return Object.keys(overrides).length ? overrides : undefined;
  }

  return {
    schemaVersion: 1,
    ascendancyChoices: Object.keys(ascendancyChoices).length ? ascendancyChoices : undefined,
    gameVersion: input.gameVersion,
    extractedAt: new Date().toISOString(),
    source: { kind: "local-game-data", path: input.sourcePath },
    nodes: filteredGraph.nodes,
    groups: filteredGraph.groups,
    edges: filteredGraph.edges,
    classStarts,
    classPassiveOverrides: passiveOverrides((input.classPassiveOverrides ?? []).map(row => ({
      ...row, owner: characters.get(String(row.CharacterToOverrideFor))?.Name,
    }))),
    ascendancyPassiveOverrides: passiveOverrides((input.ascendancyPassiveOverrides ?? []).map(row => ({
      ...row, owner: ascendanciesByIndex.get(String(row.AscendancyToOverrideFor))?.Id,
    }))),
    bounds: computeBounds(Object.values(filteredGraph.nodes)),
  };
}

function readGroup(reader: BinaryReader, groupIndex: number): ParsedPassiveSkillGroup {
  const x = reader.readF32();
  const y = reader.readF32();
  const groupAssociationKey = reader.readU32();
  const groupBackgroundOverride = reader.readU32();
  const isJewelPositionReference = reader.readU8() !== 0;
  const nodeCount = reader.readU32();
  const nodes = Array.from({ length: nodeCount }, () => readNode(reader));
  return {
    id: String(groupIndex),
    position: { x, y },
    groupAssociationKey,
    groupBackgroundOverride,
    isJewelPositionReference,
    nodes,
  };
}

function readNode(reader: BinaryReader): ParsedPassiveSkillNode {
  const id = reader.readU32();
  const orbit = reader.readU32();
  const orbitIndex = reader.readU32();
  const connectionCount = reader.readU32();
  const connections = Array.from({ length: connectionCount }, () => ({
    nodeId: reader.readU32(),
    orbit: reader.readI32(),
  }));

  return { id, orbit, orbitIndex, connections };
}

function normalizeNodeRef(
  nodeRef: ParsedPassiveSkillNode,
  group: ParsedPassiveSkillGroup,
  orbits: number[],
  rootNodeIds: Set<string>,
  skill: Poe2PassiveSkillRow | undefined,
  statFormatter: StatDescriptionFormatter | undefined,
  masteryGroupsByIndex: Map<string, Poe2PassiveSkillMasteryGroupRow>,
  masteryEffectsByIndex: Map<string, Poe2PassiveSkillMasteryEffectRow>,
  ascendanciesByIndex: Map<string, Poe2AscendancyRow>,
  visibilityUnlocksByAscendancyIndex: Map<string, Pick<TreeNodeVisibility, "unlockNodeId" | "unlockNodeName">>,
  grantedEffectsBySkillGemIndex: Map<string, GrantedPassiveSkill[]>,
  activeSkillsByIndex: Map<string, Poe2ActiveSkillRow>,
  activeSkillsByGrantedEffectId: Map<string, Poe2ActiveSkillRow>,
  grantedEffectStatSetsByIndex: Map<string, Poe2GrantedEffectStatSetRow>,
  grantedSkillStatFormatter: StatDescriptionFormatter | undefined,
): TreeNode {
  const id = String(nodeRef.id);
  const classStart = rootNodeIds.has(id) || Boolean(skill?.IsAscendancyStartingNode);
  const keystone = Boolean(skill?.IsKeystone);
  const notable = Boolean(skill?.IsNotable);
  const jewelSocket = Boolean(skill?.IsJewelSocket);
  const masteryEffects = isMasterySkill(skill)
    ? formatMasteryEffects(skill, masteryGroupsByIndex, masteryEffectsByIndex, statFormatter)
    : [];
  const mastery = isMasterySkill(skill);
  const ascendancy = isAscendancySkill(skill);
  const ascendancyMetadata = normalizeAscendancy(skill, ascendanciesByIndex);
  const visibility = normalizeVisibility(skill, ascendanciesByIndex, visibilityUnlocksByAscendancyIndex);
  const stats = uniqueLines([
    ...formatStats(skill, statFormatter),
    ...formatPassiveMetadataStats(
      skill,
      grantedSkillStatFormatter,
      grantedEffectsBySkillGemIndex,
      activeSkillsByIndex,
      activeSkillsByGrantedEffectId,
      grantedEffectStatSetsByIndex,
    ),
  ]);
  return {
    id,
    groupId: group.id,
    name: skill?.Name,
    stats,
    layout: {
      orbit: nodeRef.orbit,
      orbitIndex: nodeRef.orbitIndex,
    },
    position: resolveNodePosition(group.position, nodeRef, orbits),
    flags: {
      classStart,
      attribute: Boolean(skill?.IsAttribute),
      small: !classStart && !keystone && !notable && !jewelSocket,
      notable,
      keystone,
      jewelSocket,
      mastery,
      ascendancy,
    },
    masteryEffects: masteryEffects.length > 0 ? masteryEffects : undefined,
    ascendancy: ascendancyMetadata,
    visibility,
    art: normalizePassiveIconArt(skill),
  };
}

function normalizePassiveIconArt(skill: Poe2PassiveSkillRow | undefined): TreeNode["art"] {
  if (typeof skill?.Icon_DDSFile !== "string" || skill.Icon_DDSFile.trim() === "") return undefined;
  return { icon: skill.Icon_DDSFile, assetKey: passiveIconAssetKey(skill.Icon_DDSFile) };
}

function resolveNodePosition(
  groupPosition: { x: number; y: number },
  nodeRef: ParsedPassiveSkillNode,
  orbits: number[],
): { x: number; y: number } {
  const radius = POE2_ORBIT_RADII[nodeRef.orbit] ?? nodeRef.orbit * 100;
  const positionsInOrbit = orbits[nodeRef.orbit] ?? 1;
  const angle = -Math.PI / 2 + (Math.PI * 2 * nodeRef.orbitIndex) / positionsInOrbit;
  return {
    x: roundCoordinate(groupPosition.x + Math.cos(angle) * radius),
    y: roundCoordinate(groupPosition.y + Math.sin(angle) * radius),
  };
}

function formatStats(source: StatSource | undefined, statFormatter: StatDescriptionFormatter | undefined): string[] {
  if (!source || !Array.isArray(source.Stats)) return [];
  const values = [
    source.Stat1Value, source.Stat2Value, source.Stat3Value, source.Stat4Value,
    source.Stat5Value, source.Stat6Value, source.Stat7Value,
  ];
  const formattedStats = statFormatter?.formatAll?.(source.Stats, values);
  return source.Stats.flatMap((statId, index) => {
    if (statId === null || statId === undefined) return [];
    const value = values[index];
    const formatted = formatStatLine(statId, value, statFormatter, { formatted: formattedStats?.[index] });
    return formatted === undefined ? [] : [formatted];
  });
}

function formatPassiveMetadataStats(
  skill: Poe2PassiveSkillRow | undefined,
  statFormatter: StatDescriptionFormatter | undefined,
  grantedEffectsBySkillGemIndex: Map<string, GrantedPassiveSkill[]>,
  activeSkillsByIndex: Map<string, Poe2ActiveSkillRow>,
  activeSkillsByGrantedEffectId: Map<string, Poe2ActiveSkillRow>,
  grantedEffectStatSetsByIndex: Map<string, Poe2GrantedEffectStatSetRow>,
): string[] {
  if (!skill) return [];

  const lines: string[] = [];
  const grantedEffects = resolveRow(skill.GrantedSkill, grantedEffectsBySkillGemIndex) ?? [];
  for (const { effect: grantedEffect, name } of grantedEffects) {
    const activeSkill = resolveActiveSkill(grantedEffect, activeSkillsByIndex, activeSkillsByGrantedEffectId);
    const activeSkillName = name || cleanEffectText(activeSkill?.DisplayedName) || cleanEffectText(activeSkill?.Id);
    if (activeSkillName) lines.push(`Grants Skill: ${activeSkillName}`);

    const description =
      cleanEffectText(activeSkill?.Description)
      || cleanEffectText(activeSkill?.WebsiteDescription)
      || cleanEffectText(activeSkill?.ShortDescription);
    if (description) lines.push(description);

    if (!description) {
      const statSetRefs = [grantedEffect.StatSet, ...(grantedEffect.AdditionalStatSets ?? [])];
      for (const statSetRef of statSetRefs) {
        const statSet = resolveRow(statSetRef, grantedEffectStatSetsByIndex);
        lines.push(...formatGrantedEffectStatSetStats(statSet, statFormatter));
      }
    }
  }

  if (isPositiveNumber(skill.WeaponPointsGranted)) {
    lines.push(`+${skill.WeaponPointsGranted} Weapon Set Passive Skill Points`);
  }
  if (isPositiveNumber(skill.SkillPointsGranted)) {
    lines.push(`+${skill.SkillPointsGranted} Passive Skill Points`);
  }
  if (skill.IsMultipleChoice && skill.Id !== "AscendancyRanger3Notable8_Choice_") {
    lines.push("Choose one connected Ascendancy passive");
  }

  const flavourText = cleanEffectText(skill.FlavourText);
  if (lines.length === 0 && flavourText) lines.push(flavourText);

  return uniqueLines(lines);
}

function formatGrantedEffectStatSetStats(
  statSet: Poe2GrantedEffectStatSetRow | undefined,
  statFormatter: StatDescriptionFormatter | undefined,
): string[] {
  if (!statSet) return [];

  const implicitStats = Array.isArray(statSet.ImplicitStats) ? statSet.ImplicitStats : [];
  const constantStats = Array.isArray(statSet.ConstantStats) ? statSet.ConstantStats : [];
  const constantStatValues = Array.isArray(statSet.ConstantStatsValues) ? statSet.ConstantStatsValues : [];
  const values = constantStats.map((_, index) => (
    typeof constantStatValues[index] === "number" ? constantStatValues[index] as number : undefined
  ));
  const formattedStats = statFormatter?.formatAll?.(constantStats, values);
  const lines: string[] = [];

  for (const statId of implicitStats) {
    const formatted = formatStatLine(statId, undefined, statFormatter, { fallback: false });
    if (formatted !== undefined) lines.push(formatted);
  }
  for (let index = 0; index < constantStats.length; index += 1) {
    const statId = constantStats[index];
    const formatted = formatStatLine(statId, values[index], statFormatter, { fallback: false, formatted: formattedStats?.[index] });
    if (formatted !== undefined) lines.push(formatted);
  }

  return uniqueLines(lines);
}

function formatStatLine(
  statId: unknown,
  value: number | undefined,
  statFormatter: StatDescriptionFormatter | undefined,
  options: { fallback?: boolean; formatted?: string } = {},
): string | undefined {
  if (statId === null || statId === undefined) return undefined;
  const fallback = typeof value === "number" ? `stat:${String(statId)}=${value}` : `stat:${String(statId)}`;
  const formatted = options.formatted ?? statFormatter?.(statId, value);
  if (formatted !== undefined) return formatted.trim() === "" ? undefined : formatted;
  return options.fallback === false ? undefined : fallback;
}

function formatMasteryEffects(
  skill: Poe2PassiveSkillRow | undefined,
  masteryGroupsByIndex: Map<string, Poe2PassiveSkillMasteryGroupRow>,
  masteryEffectsByIndex: Map<string, Poe2PassiveSkillMasteryEffectRow>,
  statFormatter: StatDescriptionFormatter | undefined,
): TreeNodeMasteryEffect[] {
  if (skill?.MasteryGroup === undefined || skill.MasteryGroup === null) return [];
  const masteryGroup = masteryGroupsByIndex.get(String(skill.MasteryGroup));
  if (!masteryGroup || !Array.isArray(masteryGroup.MasteryEffects)) return [];

  return masteryGroup.MasteryEffects.flatMap((effectRef) => {
    if (effectRef === null || effectRef === undefined) return [];
    const effect = masteryEffectsByIndex.get(String(effectRef));
    if (!effect) return [];
    const stats = formatStats(effect, statFormatter);
    if (stats.length === 0) return [];
    return [{ id: effect.Id?.trim() || String(effectRef), stats }];
  });
}

function indexRows<T extends { _index?: number }>(rows: T[]): Map<string, T> {
  const rowsByIndex = new Map<string, T>();
  for (const row of rows) {
    if (row._index !== undefined) rowsByIndex.set(String(row._index), row);
  }
  return rowsByIndex;
}

function indexGrantedSkills(
  skillGems: Poe2SkillGemRow[],
  gemEffects: Poe2GemEffectRow[],
  grantedEffects: Poe2GrantedEffectRow[],
  baseItemTypes: Poe2BaseItemTypeRow[],
): Map<string, GrantedPassiveSkill[]> {
  const effectsByIndex = indexRows(gemEffects);
  const grantedByIndex = indexRows(grantedEffects);
  const itemsByIndex = indexRows(baseItemTypes);
  const skillsByIndex = new Map<string, GrantedPassiveSkill[]>();

  // PassiveSkills.GrantedSkill -> SkillGems -> GemEffects -> GrantedEffects.
  for (const gem of skillGems) {
    if (gem._index === undefined) continue;
    const name = cleanEffectText(resolveRow(gem.BaseItemType, itemsByIndex)?.Name);
    const resolved = new Set<Poe2GrantedEffectRow>();
    for (const effectRef of gem.GemEffects ?? []) {
      const effect = resolveRow(effectRef, effectsByIndex);
      if (!effect) continue;
      const granted = resolveRow(effect.GrantedEffect, grantedByIndex);
      if (granted) resolved.add(granted);
    }
    skillsByIndex.set(String(gem._index), [...resolved].map((effect) => ({ effect, name })));
  }
  return skillsByIndex;
}

function isRemovedIconOnlyPassive(skill: Poe2PassiveSkillRow | undefined): boolean {
  return Boolean(skill?.IsJustIcon);
}

function isMasterySkill(skill: Poe2PassiveSkillRow | undefined): boolean {
  return Boolean(skill?.IsJustIcon && skill.MasteryGroup !== undefined && skill.MasteryGroup !== null);
}

function indexActiveSkillsByGrantedEffectId(rows: Poe2ActiveSkillRow[]): Map<string, Poe2ActiveSkillRow> {
  const rowsByGrantedEffectId = new Map<string, Poe2ActiveSkillRow>();
  for (const row of rows) {
    if (row.GrantedEffect !== undefined && row.GrantedEffect !== null && String(row.GrantedEffect).trim() !== "") {
      rowsByGrantedEffectId.set(String(row.GrantedEffect), row);
    }
  }
  return rowsByGrantedEffectId;
}

function resolveRow<T>(ref: unknown, rowsByIndex: Map<string, T>): T | undefined {
  if (ref === null || ref === undefined) return undefined;
  return rowsByIndex.get(String(ref));
}

function resolveActiveSkill(
  grantedEffect: Poe2GrantedEffectRow,
  activeSkillsByIndex: Map<string, Poe2ActiveSkillRow>,
  activeSkillsByGrantedEffectId: Map<string, Poe2ActiveSkillRow>,
): Poe2ActiveSkillRow | undefined {
  if (grantedEffect.ActiveSkill !== undefined && grantedEffect.ActiveSkill !== null) {
    return activeSkillsByIndex.get(String(grantedEffect.ActiveSkill));
  }
  if (grantedEffect.Id !== undefined && grantedEffect.Id.trim() !== "") {
    return activeSkillsByGrantedEffectId.get(grantedEffect.Id);
  }
  return undefined;
}

function cleanEffectText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, "$2")
    .replace(/\[([^\]]+)\]/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function uniqueLines(lines: string[]): string[] {
  const seen = new Set<string>();
  return lines.filter((line) => {
    const trimmed = line.trim();
    if (trimmed === "" || seen.has(trimmed)) return false;
    seen.add(trimmed);
    return true;
  });
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && value > 0;
}

function isAscendancySkill(skill: Poe2PassiveSkillRow | undefined): boolean {
  if (!skill) return false;
  return skill.Ascendancy !== undefined && skill.Ascendancy !== null
    || Boolean(skill.IsAscendancyStartingNode)
    || Boolean(skill.Id?.startsWith("Ascendancy"));
}

function normalizeAscendancy(
  skill: Poe2PassiveSkillRow | undefined,
  ascendanciesByIndex: Map<string, Poe2AscendancyRow>,
): TreeNodeAscendancy | undefined {
  if (!skill || skill.Ascendancy === undefined || skill.Ascendancy === null) return undefined;
  const ascendancy = ascendanciesByIndex.get(String(skill.Ascendancy));
  if (!ascendancy) return undefined;

  const id = ascendancy.Id?.trim() || String(skill.Ascendancy);
  return {
    id,
    name: ascendancy.Name?.trim() || skill.Name?.trim() || id,
    className: classNameFromAscendancyId(id),
    disabled: Boolean(ascendancy.Disabled),
    startNode: Boolean(skill.IsAscendancyStartingNode),
  };
}

function normalizeVisibility(
  skill: Poe2PassiveSkillRow | undefined,
  ascendanciesByIndex: Map<string, Poe2AscendancyRow>,
  visibilityUnlocksByAscendancyIndex: Map<string, Pick<TreeNodeVisibility, "unlockNodeId" | "unlockNodeName">>,
): TreeNodeVisibility | undefined {
  if (!skill || skill.VisibleForAscendancy === undefined || skill.VisibleForAscendancy === null) return undefined;
  const ascendancyIndex = String(skill.VisibleForAscendancy);
  const ascendancy = ascendanciesByIndex.get(ascendancyIndex);
  if (!ascendancy) return undefined;

  const id = ascendancy.Id?.trim() || ascendancyIndex;
  const unlock = visibilityUnlocksByAscendancyIndex.get(ascendancyIndex);
  return {
    requiredAscendancy: {
      id,
      name: ascendancy.Name?.trim() || id,
      className: classNameFromAscendancyId(id),
    },
    ...unlock,
  };
}

function buildVisibilityUnlocksByAscendancyIndex(
  passiveSkills: Poe2PassiveSkillRow[],
  ascendanciesByIndex: Map<string, Poe2AscendancyRow>,
): Map<string, Pick<TreeNodeVisibility, "unlockNodeId" | "unlockNodeName">> {
  const unlocks = new Map<string, Pick<TreeNodeVisibility, "unlockNodeId" | "unlockNodeName">>();
  for (const [ascendancyIndex, ascendancy] of ascendanciesByIndex) {
    const ascendancyId = ascendancy.Id?.trim() || ascendancyIndex;
    const unlockNodeName = gatedPassiveUnlockNodeNamesByAscendancyId.get(ascendancyId);
    if (!unlockNodeName) continue;

    const unlockSkill = passiveSkills.find((skill) => (
      String(skill.Ascendancy) === ascendancyIndex
      && normalizeName(skill.Name) === normalizeName(unlockNodeName)
      && skill.PassiveSkillGraphId !== undefined
      && skill.PassiveSkillGraphId !== null
    ));
    if (!unlockSkill) continue;

    unlocks.set(ascendancyIndex, {
      unlockNodeId: String(unlockSkill.PassiveSkillGraphId),
      unlockNodeName: unlockSkill.Name?.trim() || unlockNodeName,
    });
  }
  return unlocks;
}

function normalizeName(value: string | undefined): string {
  return value?.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() ?? "";
}

function classNameFromAscendancyId(id: string): string {
  const match = id.match(/^[A-Za-z ]+(?=\d|$)/);
  return match?.[0].trim() || id;
}

function buildClassStarts(
  rootNodeIds: number[],
  skillsByGraphId: Map<string, Poe2PassiveSkillRow>,
): TreeGraph["classStarts"] {
  return Object.fromEntries(
    rootNodeIds.map((id, index) => {
      const skill = skillsByGraphId.get(String(id));
      const classId = skill?.Name?.trim() || skill?.Id?.trim() || `root-${index}`;
      return [classId, String(id)];
    }),
  );
}

function dedupeEdges(edges: TreeEdge[]): TreeEdge[] {
  const seen = new Set<string>();
  return edges.filter((edge) => {
    const key = [edge.from, edge.to].sort().join("::");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function filterDisconnectedNonStartNodes(
  nodes: TreeGraph["nodes"],
  groups: TreeGraph["groups"],
  edges: TreeEdge[],
): Pick<TreeGraph, "nodes" | "groups" | "edges"> {
  const nodeIds = new Set(Object.keys(nodes));
  const structurallyValidEdges = edges.filter((edge) => nodeIds.has(edge.from) && nodeIds.has(edge.to));
  const connectedNodeIds = new Set<string>();
  for (const edge of structurallyValidEdges) {
    connectedNodeIds.add(edge.from);
    connectedNodeIds.add(edge.to);
  }

  const filteredNodes = Object.fromEntries(
    Object.entries(nodes).filter(([nodeId, node]) => node.flags.classStart || connectedNodeIds.has(nodeId)),
  );
  const filteredNodeIds = new Set(Object.keys(filteredNodes));
  const filteredGroups = Object.fromEntries(
    Object.entries(groups)
      .map(([groupId, group]) => [
        groupId,
        {
          ...group,
          nodeIds: group.nodeIds.filter((nodeId) => filteredNodeIds.has(nodeId)),
        },
      ] as const)
      .filter(([, group]) => group.nodeIds.length > 0),
  );
  const filteredEdges = structurallyValidEdges.filter((edge) => filteredNodeIds.has(edge.from) && filteredNodeIds.has(edge.to));

  return { nodes: filteredNodes, groups: filteredGroups, edges: filteredEdges };
}

function computeBounds(nodes: TreeNode[]): TreeGraph["bounds"] {
  const xs = nodes.map((node) => node.position.x).filter(Number.isFinite);
  const ys = nodes.map((node) => node.position.y).filter(Number.isFinite);
  return {
    minX: xs.length > 0 ? Math.min(...xs) : 0,
    maxX: xs.length > 0 ? Math.max(...xs) : 0,
    minY: ys.length > 0 ? Math.min(...ys) : 0,
    maxY: ys.length > 0 ? Math.max(...ys) : 0,
  };
}

function roundCoordinate(value: number): number {
  return Number(value.toFixed(6));
}

class BinaryReader {
  private offset = 0;
  private readonly view: DataView;

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get done(): boolean {
    return this.offset === this.bytes.byteLength;
  }

  get remainingBytes(): number {
    return this.bytes.byteLength - this.offset;
  }

  readU8(): number {
    this.assertAvailable(1);
    const value = this.view.getUint8(this.offset);
    this.offset += 1;
    return value;
  }

  readU32(): number {
    this.assertAvailable(4);
    const value = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return value;
  }

  readI32(): number {
    this.assertAvailable(4);
    const value = this.view.getInt32(this.offset, true);
    this.offset += 4;
    return value;
  }

  readF32(): number {
    this.assertAvailable(4);
    const value = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return value;
  }

  skip(count: number): void {
    this.assertAvailable(count);
    this.offset += count;
  }

  private assertAvailable(count: number): void {
    if (this.offset + count > this.bytes.byteLength) {
      throw new Error("Passive skill graph ended unexpectedly");
    }
  }
}
