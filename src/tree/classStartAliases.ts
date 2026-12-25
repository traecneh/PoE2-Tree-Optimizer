import type { ClassId, NodeId, TreeGraph } from "./types";

export type ClassStartOption = {
  id: string;
  label: string;
  className: string;
  rootClassId: ClassId;
  nodeId: NodeId;
  ascendancy?: {
    id: string;
    name: string;
    startNodeId: NodeId;
  };
};

export type PobClassStartMetadata = {
  className?: string;
  ascendClassName?: string;
  treeVersion?: string;
  allocatedNodeIds?: NodeId[];
};

export type PobClassStartResolution =
  | { kind: "matched"; source: "metadata" | "allocated-start"; option: ClassStartOption }
  | { kind: "ambiguous"; source: "allocated-start"; labels: string[] }
  | { kind: "not-found"; source: "metadata"; className?: string; ascendClassName?: string }
  | { kind: "none" };

const poe2ClassStartAliases: Array<Omit<ClassStartOption, "nodeId" | "ascendancy">> = [
  { id: "witch", label: "Witch", className: "Witch", rootClassId: "WITCH" },
  { id: "ranger", label: "Ranger", className: "Ranger", rootClassId: "RANGER" },
  { id: "warrior", label: "Warrior", className: "Warrior", rootClassId: "MARAUDER" },
  { id: "sorceress", label: "Sorceress", className: "Sorceress", rootClassId: "WITCH" },
  { id: "huntress", label: "Huntress", className: "Huntress", rootClassId: "RANGER" },
  { id: "mercenary", label: "Mercenary", className: "Mercenary", rootClassId: "DUELIST" },
  { id: "monk", label: "Monk", className: "Monk", rootClassId: "SIX" },
  { id: "druid", label: "Druid", className: "Druid", rootClassId: "TEMPLAR" },
];

function classAliasesForGraph(graph: TreeGraph) {
  return /^[1-9]\d*\./.test(graph.gameVersion) ? [
    ...poe2ClassStartAliases,
    { id: "duelist", label: "Duelist", className: "Duelist", rootClassId: "DUELIST" },
    { id: "shadow", label: "Shadow", className: "Shadow", rootClassId: "SIX" },
  ] : poe2ClassStartAliases;
}

// Keep source IDs/class keys intact; only main-root display names are replaced.
export function withClassStartDisplayNames(graph: TreeGraph): TreeGraph {
  const namesByNodeId = new Map<NodeId, string[]>();
  for (const alias of classAliasesForGraph(graph)) {
    const nodeId = graph.classStarts[alias.rootClassId];
    if (!nodeId) continue;
    const node = graph.nodes[nodeId];
    if (!node?.flags.classStart || node.flags.ascendancy) continue;
    const names = namesByNodeId.get(nodeId) ?? [];
    if (!names.includes(alias.className)) names.push(alias.className);
    namesByNodeId.set(nodeId, names);
  }
  const changed = [...namesByNodeId].flatMap(([nodeId, names]) => {
    const name = names.join(" / ");
    return graph.nodes[nodeId].name === name ? [] : [[nodeId, { ...graph.nodes[nodeId], name }] as const];
  });
  return changed.length ? { ...graph, nodes: { ...graph.nodes, ...Object.fromEntries(changed) } } : graph;
}

export function buildClassStartOptions(graph: TreeGraph): ClassStartOption[] {
  const starts = activeAscendancyStarts(graph);
  const aliasOptions = classAliasesForGraph(graph).flatMap((alias) => {
    const nodeId = graph.classStarts[alias.rootClassId];
    if (!nodeId || !graph.nodes[nodeId]) return [];

    const baseOption = { ...alias, nodeId };
    const ascendancyOptions = (starts.get(alias.className) ?? []).map((ascendancy) => ({
      ...alias,
      id: `${alias.id}:${ascendancy.id}`,
      label: `${alias.label} - ${ascendancy.name}`,
      nodeId,
      ascendancy,
    }));
    return [baseOption, ...ascendancyOptions];
  });

  if (aliasOptions.length > 0) return aliasOptions;

  return Object.entries(graph.classStarts)
    .filter(([, nodeId]) => Boolean(graph.nodes[nodeId]))
    .map(([classId, nodeId]) => ({
      id: classId,
      label: classId,
      className: classId,
      rootClassId: classId,
      nodeId,
    }));
}

export function resolveClassStartOptionFromPobMetadata(
  options: ClassStartOption[],
  metadata: PobClassStartMetadata,
): PobClassStartResolution {
  const className = normalizePobName(metadata.className);
  const ascendClassName = normalizePobName(metadata.ascendClassName);

  if (className) {
    const exact = options.filter(option => normalizePobName(option.className) === className);
    const legacyName = normalizePobClassName(className);
    const legacyTree = /^0[._]/.test(metadata.treeVersion ?? "");
    const classOptions = exact.length && !legacyTree ? exact
      : options.filter(option => normalizePobName(option.className) === legacyName);
    if (classOptions.length === 0) {
      return {
        kind: "not-found",
        source: "metadata",
        className: metadata.className,
        ascendClassName: metadata.ascendClassName,
      };
    }

    if (ascendClassName) {
      const ascendancyOption = classOptions.find((option) => (
        option.ascendancy
        && (
          normalizePobName(option.ascendancy.name) === ascendClassName
          || normalizePobName(option.ascendancy.id) === ascendClassName
        )
      ));
      if (ascendancyOption) {
        return { kind: "matched", source: "metadata", option: ascendancyOption };
      }
    }

    return {
      kind: "matched",
      source: "metadata",
      option: classOptions.find((option) => !option.ascendancy) ?? classOptions[0],
    };
  }

  return resolveClassStartOptionFromAllocatedNodeIds(options, metadata.allocatedNodeIds ?? []);
}

function resolveClassStartOptionFromAllocatedNodeIds(
  options: ClassStartOption[],
  allocatedNodeIds: NodeId[],
): PobClassStartResolution {
  const allocatedNodeIdSet = new Set(allocatedNodeIds);
  const optionsByNodeId = new Map<NodeId, ClassStartOption[]>();
  for (const option of options) {
    const existing = optionsByNodeId.get(option.nodeId);
    if (existing) existing.push(option);
    else optionsByNodeId.set(option.nodeId, [option]);
  }

  const candidateGroups = Array.from(optionsByNodeId.entries())
    .filter(([nodeId]) => allocatedNodeIdSet.has(nodeId))
    .map(([, nodeOptions]) => nodeOptions);

  if (candidateGroups.length === 0) return { kind: "none" };

  const classNames = new Map<string, ClassStartOption[]>();
  for (const nodeOptions of candidateGroups) {
    for (const option of nodeOptions) {
      const key = normalizePobName(option.className);
      const existing = classNames.get(key);
      if (existing) existing.push(option);
      else classNames.set(key, [option]);
    }
  }

  if (classNames.size !== 1) {
    return {
      kind: "ambiguous",
      source: "allocated-start",
      labels: Array.from(classNames.values(), (classOptions) => (
        classOptions.find((option) => !option.ascendancy) ?? classOptions[0]
      ).label),
    };
  }

  const classOptions = Array.from(classNames.values())[0];
  return {
    kind: "matched",
    source: "allocated-start",
    option: classOptions.find((option) => !option.ascendancy) ?? classOptions[0],
  };
}

function normalizePobClassName(value: string | undefined): string {
  const normalized = normalizePobName(value);
  return classNameAliases.get(normalized) ?? normalized;
}

function normalizePobName(value: string | undefined): string {
  return value?.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() ?? "";
}

const classNameAliases = new Map<string, string>([
  ["marauder", "warrior"],
  ["duelist", "mercenary"],
  ["six", "monk"],
  ["templar", "druid"],
]);

// Multiple aliases share each root. Group the available starts in one pass.
function activeAscendancyStarts(graph: TreeGraph) {
  type Start = NonNullable<ClassStartOption["ascendancy"]>;
  const starts = new Map<string, Start[]>();
  for (const node of Object.values(graph.nodes)) {
    const a = node.ascendancy;
    if (!a?.startNode || a.disabled || !isUserFacingAscendancyName(a.name)) continue;
    const options = starts.get(a.className) ?? [];
    if (options.some(option => option.id === a.id)) continue;
    options.push({ id: a.id, name: a.name, startNodeId: node.id });
    starts.set(a.className, options);
  }
  for (const options of starts.values()) options.sort((left, right) => left.name.localeCompare(right.name));
  return starts;
}

function isUserFacingAscendancyName(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return normalized.length > 0 && !normalized.includes("dnt");
}
