export type NodeId = string;
export type GroupId = string;
export type ClassId = string;

export type TreeNodeFlags = {
  classStart?: boolean;
  attribute?: boolean;
  small?: boolean;
  notable?: boolean;
  keystone?: boolean;
  jewelSocket?: boolean;
  mastery?: boolean;
  ascendancy?: boolean;
};

export type TreeNodeMasteryEffect = {
  id: string;
  stats: string[];
};

export type TreeNodeAscendancy = {
  id: string;
  name: string;
  className: string;
  disabled: boolean;
  startNode?: boolean;
};

export type TreeNodeVisibility = {
  requiredAscendancy: {
    id: string;
    name: string;
    className: string;
  };
  unlockNodeId?: NodeId;
  unlockNodeName?: string;
};

export type TreeAscendancyChoice = {
  parentNodeId: NodeId;
  name: string;
  stats: string[];
  startClassId?: ClassId;
  passivePointsGranted?: number;
};

export type TreeNode = {
  id: NodeId;
  groupId?: GroupId;
  name?: string;
  stats: string[];
  layout?: {
    orbit: number;
    orbitIndex: number;
  };
  position: { x: number; y: number };
  flags: TreeNodeFlags;
  masteryEffects?: TreeNodeMasteryEffect[];
  ascendancy?: TreeNodeAscendancy;
  visibility?: TreeNodeVisibility;
  ascendancyChoicePlaceholderFor?: NodeId;
  art?: {
    icon?: string;
    assetKey?: string;
  };
};

export type TreeGroup = {
  id: GroupId;
  position?: { x: number; y: number };
  nodeIds: NodeId[];
};

export type TreeEdge = {
  from: NodeId;
  to: NodeId;
  connectionOrbit?: number;
};

export type TreePassiveOverride = Pick<TreeNode, "name" | "stats" | "flags" | "art" | "masteryEffects"> & {
  passiveId: NodeId;
};

export type TreePassiveOverrides = Record<string, Record<NodeId, TreePassiveOverride>>;

export type TreeGraph = {
  schemaVersion: 1;
  gameVersion: string;
  extractedAt: string;
  source: {
    kind: "local-game-data" | "fixture";
    path: string;
  };
  nodes: Record<NodeId, TreeNode>;
  groups: Record<GroupId, TreeGroup>;
  edges: TreeEdge[];
  classStarts: Record<ClassId, NodeId>;
  classPassiveOverrides?: TreePassiveOverrides;
  ascendancyPassiveOverrides?: TreePassiveOverrides;
  ascendancyChoices?: Record<NodeId, TreeAscendancyChoice>;
  bounds: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
};
