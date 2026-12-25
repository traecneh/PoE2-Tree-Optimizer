import { decompressSync, strFromU8 } from "fflate";
import { splitPersonalityStarts, type SplitPersonality } from "./splitPersonality";
import { pactId, reusedTrapId, trapResolution, type TrapChoice } from "./prosperosPact";
import { resolveAscendancyChoiceIds } from "./ascendancyChoices";
import { buildClassStartOptions, resolveClassStartOptionFromPobMetadata } from "./classStartAliases";
import { passiveOverridesFor, withPassiveOverrides } from "./passiveOverrides";
import { isAllocatableTreeEdge } from "./pathAllocation";
import { normalizeTravelAttributes, type TravelAttribute, type TravelAttributeSettings } from "./travelAttributes";
import type { NodeId, TreeGraph, TreeNode } from "./types";

export type PobBuildGoalImportResult = {
  trapNotable?: TrapChoice | "ask";
  activeSpecTitle?: string;
  splitPersonality?: SplitPersonality;
  className?: string;
  ascendClassName?: string;
  treeVersion?: string;
  travelAttributes?: TravelAttributeSettings;
  allocatedNodeIds: NodeId[];
  weaponSetNodeIds: NodeId[];
  weaponSet1NodeIds: NodeId[];
  weaponSet2NodeIds: NodeId[];
  ascendancyNodeIds: NodeId[];
  pobBasePassivePointCount: number;
  goalNodeIds: NodeId[];
  ignoredNodeIds: NodeId[];
  ignoredNodeDetails: PobIgnoredNodeDetail[];
  missingNodeIds: NodeId[];
};

export type PobIgnoredNodeReason =
  | "class-start"
  | "ascendancy"
  | "hidden"
  | "not-goalable"
  | "not-main-tree"
  | "not-connected";

export type PobIgnoredNodeDetail = {
  nodeId: NodeId;
  reason: PobIgnoredNodeReason;
};

type PobSpecElement = {
  getAttribute: (name: string) => string | null;
  getChildAttributes: (elementNamePattern: RegExp, attributeName: string) => string[];
  sockets: Map<string, string>[];
  getOverrides: (tag: "AttributeOverride" | "VariantOverride") => Map<string, string>[];
};

export function importBuildGoalsFromPobCode(code: string, graph: TreeGraph, choice?: TrapChoice): PobBuildGoalImportResult {
  return importBuildGoalsFromPobXml(decodePobBuildCode(code), graph, choice);
}

export function decodePobBuildCode(code: string): string {
  try {
    return strFromU8(decompressSync(decodeBase64UrlBytes(code)));
  } catch {
    throw new Error("Could not decode PoB build code.");
  }
}

export function importBuildGoalsFromPobXml(xmlText: string, baseGraph: TreeGraph, choice?: TrapChoice): PobBuildGoalImportResult {
  const spec = findActiveTreeSpec(xmlText);
  const options = buildClassStartOptions(baseGraph);
  const specAscendancyId = meaningfulValue(spec.getAttribute("ascendancyInternalId"));
  const specOption = specAscendancyId ? options.find(option => option.ascendancy?.id === specAscendancyId) : undefined;
  const metadata = {
    ...findBuildMetadata(xmlText),
    ...(specOption ? { className: specOption.className, ascendClassName: specOption.ascendancy?.name } : {}),
    treeVersion: meaningfulValue(spec.getAttribute("treeVersion")),
  };
  const resolution = resolveClassStartOptionFromPobMetadata(options, metadata);
  const overrides = passiveOverridesFor(baseGraph, resolution.kind === "matched" ? resolution.option : undefined);
  const graph = withPassiveOverrides(baseGraph, overrides);
  const anchorIds = new Map(Object.entries(overrides).map(([anchorId, variant]) => [variant.passiveId, anchorId]));
  const resolveNodeId = (id: NodeId) => graph.nodes[id] ? id : anchorIds.get(id) ?? id;
  const resolveNodeIds = (nodeText: string) => [...new Set(uniqueNodeIds(nodeText).map(resolveNodeId))];
  // 1.0.1 can list Path Seeker choices directly. Normalize them with legacy
  // VariantOverrides before counting points or reporting missing passives.
  const specNodeIds = resolveNodeIds(spec.getAttribute("nodes") ?? "");
  const rawAllocatedNodeIds = specNodeIds.filter(id => !graph.ascendancyChoices?.[id]);
  const weaponSet1NodeIdSet = new Set(resolveNodeIds(spec.getChildAttributes(/^WeaponSet1$/, "nodes").join(",")));
  const weaponSet2NodeIdSet = new Set(resolveNodeIds(spec.getChildAttributes(/^WeaponSet2$/, "nodes").join(",")));
  const weaponSetNodeIdSet = new Set([...weaponSet1NodeIdSet, ...weaponSet2NodeIdSet]);
  const weaponSet1NodeIds = rawAllocatedNodeIds.filter((nodeId) => weaponSet1NodeIdSet.has(nodeId));
  const weaponSet2NodeIds = rawAllocatedNodeIds.filter((nodeId) => weaponSet2NodeIdSet.has(nodeId));
  const weaponSetNodeIds = rawAllocatedNodeIds.filter((nodeId) => weaponSetNodeIdSet.has(nodeId));
  const allocatedNodeIds = rawAllocatedNodeIds.filter((nodeId) => !weaponSetNodeIdSet.has(nodeId));
  const ascendancyNodeIds = rawAllocatedNodeIds.filter((nodeId) => isPobCountedAscendancyPassive(graph.nodes[nodeId]));
  const selectedAscendancyId = resolution.kind === "matched" ? resolution.option.ascendancy?.id : undefined;
  const variantOverrides = new Map(spec.getOverrides("VariantOverride").flatMap(override => {
    const parentId = override.get("nodeId");
    return parentId ? [[parentId, override.get("effectId") ?? ""] as const] : [];
  }));
  ascendancyNodeIds.push(...resolveAscendancyChoiceIds(graph, specNodeIds, selectedAscendancyId, variantOverrides));
  const pobBasePassivePointCount = countPobBasePassivePoints(
    rawAllocatedNodeIds,
    weaponSet1NodeIds,
    weaponSet2NodeIds,
    graph,
  );
  const goalNodeIds: NodeId[] = [];
  const ignoredNodeIds: NodeId[] = [];
  const ignoredNodeDetails: PobIgnoredNodeDetail[] = [];
  const missingNodeIds: NodeId[] = [];
  const mainTreeNodeIds = findMainTreeConnectedNodeIds(graph);
  const importedConnectedNodeIds = findImportedAllocatedConnectedNodeIds(graph, allocatedNodeIds);

  for (const nodeId of allocatedNodeIds) {
    const node = graph.nodes[nodeId];
    if (!node) {
      missingNodeIds.push(nodeId);
    } else if (isBuildGoalableNode(node) && mainTreeNodeIds.has(nodeId) && importedConnectedNodeIds.has(nodeId)) {
      goalNodeIds.push(nodeId);
    } else {
      ignoredNodeIds.push(nodeId);
      ignoredNodeDetails.push({
        nodeId,
        reason: classifyIgnoredNode(node, {
          mainTreeNodeIds,
          importedConnectedNodeIds,
        }),
      });
    }
  }

  // Validate connectivity and count the original points before moving the
  // goal. The new Pact has different neighbours, so an early ID swap would
  // reject a legitimate old branch and could disconnect a jewel socket.
  const resolutionForTrap = goalNodeIds.includes(reusedTrapId) || weaponSetNodeIds.includes(reusedTrapId)
    ? trapResolution(graph, specNodeIds, metadata.treeVersion) : undefined;
  const trapNotable = resolutionForTrap === "ask" ? choice ?? "ask" : resolutionForTrap;
  const pact = trapNotable === "pact";
  const keepWeaponNodes = (ids: string[]) => pact ? ids.filter(id => id !== reusedTrapId) : ids;
  return {
    ...(trapNotable ? { trapNotable } : {}),
    splitPersonality: readSplitPersonality(xmlText, spec, graph, allocatedNodeIds),
    activeSpecTitle: spec.getAttribute("title") ?? undefined,
    ...metadata,
    travelAttributes: readTravelAttributes(spec, graph, resolveNodeId),
    allocatedNodeIds,
    weaponSetNodeIds: keepWeaponNodes(weaponSetNodeIds),
    weaponSet1NodeIds: keepWeaponNodes(weaponSet1NodeIds),
    weaponSet2NodeIds: keepWeaponNodes(weaponSet2NodeIds),
    ascendancyNodeIds,
    pobBasePassivePointCount,
    goalNodeIds: pact ? [...goalNodeIds.filter(id => id !== reusedTrapId), pactId] : goalNodeIds,
    ignoredNodeIds,
    ignoredNodeDetails,
    missingNodeIds,
  };
}

// PoB can export all six item variants together. Only the selected mod
// on an allocated socket of the active tree spec can supply a start.
function readSplitPersonality(xml: string, spec: PobSpecElement, graph: TreeGraph, allocated: string[]): SplitPersonality | undefined {
  const sockets = new Map<string, string>();
  for (const socket of spec.sockets) {
    const id = socket.get("nodeId"), item = socket.get("itemId");
    if (id && item && allocated.includes(id) && graph.nodes[id]?.flags.jewelSocket) sockets.set(item, id);
  }
  if (!sockets.size) return;
  const matches: SplitPersonality[] = [];
  for (const item of xml.matchAll(/<Item\b([^>]*?)(?<!\/)>([\s\S]*?)<\/Item>/g)) {
    const socketId = sockets.get(parseXmlAttributes(item[1]).get("id") ?? "");
    if (!socketId) continue;
    const text = decodeXmlAttribute(item[2]).replaceAll("&#39;", "'").replaceAll("’", "'");
    if (!/^\s*Split Personality\s*$/mi.test(text)) continue;
    const selected = text.match(/Selected Variant:\s*(\d+)/i)?.[1];
    for (const line of text.split(/\r?\n/)) {
      const variants = line.match(/\{variant:([\d,]+)\}/i)?.[1];
      if (variants && (!selected || !variants.split(",").includes(selected))) continue;
      const from = line.match(/Can Allocate Passive Skills from the (\w+)'s starting point/i)?.[1];
      const classId = (Object.keys(splitPersonalityStarts) as SplitPersonality["classId"][])
        .find(id => splitPersonalityStarts[id].toLowerCase() === from?.toLowerCase());
      if (classId) matches.push({ classId, socketId });
    }
  }
  return matches.length === 1 ? matches[0] : undefined;
}

function readTravelAttributes(spec: PobSpecElement, graph: TreeGraph, resolveNodeId: (id: NodeId) => NodeId): TravelAttributeSettings | undefined {
  const nodeOverrides: Record<string, TravelAttribute> = {};
  const attributeKeys = [["strNodes", "strength"], ["dexNodes", "dexterity"], ["intNodes", "intelligence"]] as const;
  // Mirror PoB's per-record Strength/Dexterity/Intelligence application order.
  for (const record of spec.getOverrides("AttributeOverride")) {
    for (const [key, attribute] of attributeKeys) {
      for (const token of (record.get(key) ?? "").split(",")) {
        const nodeId = token.trim();
        if (/^\d+$/.test(nodeId)) nodeOverrides[resolveNodeId(nodeId)] = attribute;
      }
    }
  }
  return normalizeTravelAttributes({ nodeOverrides }, graph);
}

function classifyIgnoredNode(
  node: TreeNode,
  state: {
    mainTreeNodeIds: ReadonlySet<NodeId>;
    importedConnectedNodeIds: ReadonlySet<NodeId>;
  },
): PobIgnoredNodeReason {
  if (node.flags.ascendancy) return "ascendancy";
  if (node.visibility) return "hidden";
  if (node.flags.classStart) return "class-start";
  if (!state.mainTreeNodeIds.has(node.id)) return "not-main-tree";
  if (isBuildGoalableNode(node) && !state.importedConnectedNodeIds.has(node.id)) return "not-connected";
  return "not-goalable";
}

function countPobBasePassivePoints(
  rawAllocatedNodeIds: NodeId[],
  weaponSet1NodeIds: NodeId[],
  weaponSet2NodeIds: NodeId[],
  graph: TreeGraph,
): number {
  const mainTreeAllocatedNodeCount = rawAllocatedNodeIds.filter((nodeId) => isPobCountedMainTreePassive(graph.nodes[nodeId])).length;
  const weaponSet1Count = weaponSet1NodeIds.filter((nodeId) => isPobCountedMainTreePassive(graph.nodes[nodeId])).length;
  const weaponSet2Count = weaponSet2NodeIds.filter((nodeId) => isPobCountedMainTreePassive(graph.nodes[nodeId])).length;
  return mainTreeAllocatedNodeCount - Math.min(weaponSet1Count, weaponSet2Count);
}

function isPobCountedMainTreePassive(node: TreeNode | undefined): boolean {
  return Boolean(node && !node.flags.classStart && !node.flags.ascendancy);
}

function isPobCountedAscendancyPassive(node: TreeNode | undefined): boolean {
  return Boolean(node?.flags.ascendancy && !node.flags.classStart);
}

function findBuildMetadata(xmlText: string): { className?: string; ascendClassName?: string } {
  if (typeof DOMParser === "function") {
    const document = new DOMParser().parseFromString(xmlText, "application/xml");
    if (!document.querySelector("parsererror") && document.documentElement.nodeName === "PathOfBuilding2") {
      const build = document.querySelector("Build");
      return {
        className: firstMeaningfulAttribute(build, document.documentElement, "className"),
        ascendClassName: firstMeaningfulAttribute(build, document.documentElement, "ascendClassName"),
      };
    }
  }

  const rootMatch = xmlText.match(/<PathOfBuilding2\b([^>]*)>/);
  const buildMatch = xmlText.match(/<Build\b([^>]*)>/);
  const rootAttributes = parseXmlAttributes(rootMatch?.[1] ?? "");
  const buildAttributes = parseXmlAttributes(buildMatch?.[1] ?? "");
  return {
    className: firstMeaningfulParsedAttribute(buildAttributes, rootAttributes, "className"),
    ascendClassName: firstMeaningfulParsedAttribute(buildAttributes, rootAttributes, "ascendClassName"),
  };
}

function firstMeaningfulAttribute(
  primary: Element | null,
  fallback: Element,
  name: string,
): string | undefined {
  return meaningfulValue(primary?.getAttribute(name))
    ?? meaningfulValue(fallback.getAttribute(name));
}

function firstMeaningfulParsedAttribute(
  primary: Map<string, string>,
  fallback: Map<string, string>,
  name: string,
): string | undefined {
  return meaningfulValue(primary.get(name))
    ?? meaningfulValue(fallback.get(name));
}

function meaningfulValue(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === "None" || trimmed === "NONE") return undefined;
  return trimmed;
}

function findActiveTreeSpec(xmlText: string): PobSpecElement {
  if (typeof DOMParser !== "function") {
    return findActiveTreeSpecWithoutDomParser(xmlText);
  }

  const document = new DOMParser().parseFromString(xmlText, "application/xml");
  if (document.querySelector("parsererror") || document.documentElement.nodeName !== "PathOfBuilding2") {
    throw new Error("PoB build XML is invalid.");
  }

  const tree = document.querySelector("Tree");
  const specs = Array.from(tree?.children ?? []).filter((child) => child.nodeName === "Spec");
  if (specs.length === 0) {
    throw new Error("PoB build does not contain a passive tree spec.");
  }

  const activeSpecIndex = Math.max(0, (Number(tree?.getAttribute("activeSpec")) || 1) - 1);
  return pobSpecElementFromDomElement(specs[activeSpecIndex] ?? specs[0]);
}

function findActiveTreeSpecWithoutDomParser(xmlText: string): PobSpecElement {
  if (!/<PathOfBuilding2\b/.test(xmlText)) {
    throw new Error("PoB build XML is invalid.");
  }

  const treeMatch = xmlText.match(/<Tree\b([^>]*)>([\s\S]*?)<\/Tree>/);
  if (!treeMatch) {
    throw new Error("PoB build does not contain a passive tree spec.");
  }

  const treeAttributes = parseXmlAttributes(treeMatch[1]);
  const specs = Array.from(treeMatch[2].matchAll(/<Spec\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Spec>)/g), (match) => ({
    attributes: parseXmlAttributes(match[1]),
    innerXml: match[2] ?? "",
  }));
  if (specs.length === 0) {
    throw new Error("PoB build does not contain a passive tree spec.");
  }

  const activeSpecIndex = Math.max(0, (Number(treeAttributes.get("activeSpec")) || 1) - 1);
  const spec = specs[activeSpecIndex] ?? specs[0];
  return {
    sockets: Array.from(spec.innerXml.matchAll(/<Socket\b([^>]*)>/g), match => parseXmlAttributes(match[1])),
    getAttribute: (name: string) => spec.attributes.get(name) ?? null,
    getChildAttributes: (elementNamePattern: RegExp, attributeName: string) => (
      Array.from(spec.innerXml.matchAll(/<([A-Za-z_:][\w:.-]*)\b([^>]*)>/g))
        .filter((match) => matchesElementName(elementNamePattern, match[1]))
        .map((match) => parseXmlAttributes(match[2]).get(attributeName))
        .filter((value): value is string => value !== undefined)
    ),
    getOverrides: (tag) => Array.from(spec.innerXml.matchAll(/<Overrides\b[^>]*?(?<!\/)>([\s\S]*?)<\/Overrides>/g))
      .flatMap((container) => Array.from(container[1].matchAll(new RegExp(`<${tag}\\b([^>]*)>`, "g")),
        (match) => parseXmlAttributes(match[1]))),
  };
}

function pobSpecElementFromDomElement(element: Element): PobSpecElement {
  return {
    sockets: Array.from(element.querySelectorAll("Sockets > Socket"), socket =>
      new Map(Array.from(socket.attributes, attr => [attr.name, attr.value]))),
    getAttribute: (name: string) => element.getAttribute(name),
    getChildAttributes: (elementNamePattern: RegExp, attributeName: string) => (
      Array.from(element.children)
        .filter((child) => matchesElementName(elementNamePattern, child.nodeName))
        .map((child) => child.getAttribute(attributeName))
        .filter((value): value is string => value !== null)
    ),
    getOverrides: (tag) => Array.from(element.children)
      .filter((child) => child.nodeName === "Overrides")
      .flatMap((container) => Array.from(container.children)
        .filter((child) => child.nodeName === tag)
        .map((child) => new Map(Array.from(child.attributes, (attribute) => [attribute.name, attribute.value])))),
  };
}

function matchesElementName(pattern: RegExp, elementName: string): boolean {
  pattern.lastIndex = 0;
  return pattern.test(elementName);
}

function parseXmlAttributes(attributeText: string): Map<string, string> {
  const attributes = new Map<string, string>();
  for (const match of attributeText.matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*"([^"]*)"/g)) {
    attributes.set(match[1], decodeXmlAttribute(match[2]));
  }

  return attributes;
}

function decodeXmlAttribute(value: string): string {
  return value
    .replaceAll("&quot;", "\"")
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function uniqueNodeIds(nodeText: string): NodeId[] {
  return Array.from(new Set(Array.from(nodeText.matchAll(/\d+/g), ([nodeId]) => nodeId)));
}

function isBuildGoalableNode(node: TreeNode): boolean {
  return Boolean(node.flags.notable || node.flags.keystone || node.flags.jewelSocket);
}

function findMainTreeConnectedNodeIds(graph: TreeGraph): Set<NodeId> {
  return findReachableNodeIds(
    buildAllocatableAdjacency(graph),
    Object.values(graph.classStarts).filter((nodeId) => graph.nodes[nodeId]),
  );
}

function findImportedAllocatedConnectedNodeIds(graph: TreeGraph, allocatedNodeIds: NodeId[]): Set<NodeId> {
  const allowedNodeIds = new Set<NodeId>(allocatedNodeIds.filter((nodeId) => graph.nodes[nodeId]));
  for (const nodeId of Object.values(graph.classStarts)) {
    if (graph.nodes[nodeId]) {
      allowedNodeIds.add(nodeId);
    }
  }

  return findReachableNodeIds(
    buildAllocatableAdjacency(graph, allowedNodeIds),
    Object.values(graph.classStarts).filter((nodeId) => graph.nodes[nodeId]),
  );
}

function buildAllocatableAdjacency(graph: TreeGraph, allowedNodeIds?: ReadonlySet<NodeId>): Map<NodeId, NodeId[]> {
  const adjacency = new Map<NodeId, NodeId[]>();
  for (const edge of graph.edges) {
    if (!isAllocatableTreeEdge(graph, edge)) continue;
    if (allowedNodeIds && (!allowedNodeIds.has(edge.from) || !allowedNodeIds.has(edge.to))) continue;
    appendNeighbor(adjacency, edge.from, edge.to);
    appendNeighbor(adjacency, edge.to, edge.from);
  }

  return adjacency;
}

function findReachableNodeIds(adjacency: Map<NodeId, NodeId[]>, startNodeIds: NodeId[]): Set<NodeId> {
  const connectedNodeIds = new Set<NodeId>();
  const queue = [...startNodeIds];
  for (const nodeId of queue) {
    connectedNodeIds.add(nodeId);
  }

  for (let index = 0; index < queue.length; index += 1) {
    const current = queue[index];
    for (const next of adjacency.get(current) ?? []) {
      if (connectedNodeIds.has(next)) continue;
      connectedNodeIds.add(next);
      queue.push(next);
    }
  }

  return connectedNodeIds;
}

function appendNeighbor(adjacency: Map<NodeId, NodeId[]>, from: NodeId, to: NodeId) {
  const neighbors = adjacency.get(from);
  if (neighbors) neighbors.push(to);
  else adjacency.set(from, [to]);
}

function decodeBase64UrlBytes(input: string): Uint8Array {
  const base64 = input.trim().replace(/\s+/g, "").replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
  if (typeof atob === "function") {
    const binary = atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
  }

  if (typeof Buffer !== "undefined") {
    return Uint8Array.from(Buffer.from(padded, "base64"));
  }

  throw new Error("No base64 decoder is available.");
}
