import { publicAssetPath } from "../tree/publicAssetPaths";

export type AtlasTreeSummary = {
  gameVersion: string;
  extractedAt: string;
  nodes: number;
  connections: number;
  groups: number;
  notables: number;
  keystones: number;
  jewelSockets: number;
  ascendancies: number;
  startPositions: number;
};

declare const __ATLAS_TREE_SUMMARY__: AtlasTreeSummary;

export const treeSummary = __ATLAS_TREE_SUMMARY__;
// Latest published game patch: https://www.pathofexile.com/forum/view-thread/4016665
export const gameVersion = "0.5.5h";
export const overviewHref = publicAssetPath("");
export const optimizerHref = publicAssetPath("skill-tree/");
export const monstersHref = publicAssetPath("monsters/");

export const atlasPages = [
  { id: "overview", title: "Overview", href: overviewHref, terms: "path of exile 2 game atlas introduction" },
  { id: "optimizer", title: "Skill Tree Optimizer", href: optimizerHref, terms: "planner builds routes passive tree" },
  { id: "monsters", title: "Spectres", href: monstersHref, terms: "monsters bind spectre spirit reservation campaign leveling" },
  { id: "resources", title: "Resources", href: `${overviewHref}#official-resources`, terms: "official grinding gear games website steam patch notes community discord" },
  { id: "versions", title: "Version Tracking", href: `${overviewHref}#versions`, terms: "versions patch updates game snapshot tree data" },
  { id: "coverage", title: "Atlas Coverage", href: `${overviewHref}#atlas-coverage`, terms: "coverage stats nodes connections groups game data" },
] as const;

export const resources = [
  { id: "website", title: "Official Site", description: "Game overview, media, and platform links.", href: "https://pathofexile2.com/" },
  { id: "steam", title: "Steam", description: "Store page, system requirements, and Steam announcements.", href: "https://store.steampowered.com/app/2694490/Path_of_Exile_2/" },
  { id: "patches", title: "Patch Notes", description: "Balance changes, fixes, and game updates from the developers.", href: "https://www.pathofexile.com/forum/view-forum/2212" },
  { id: "developer", title: "Grinding Gear Games", description: "The studio behind Path of Exile 2.", href: "https://www.grindinggear.com/" },
  { id: "discord", title: "Community Discord", description: "Player-run server for Path of Exile 1 and 2, with build help and group finding.", href: "https://discord.com/invite/pathofexile" },
] as const;

type IndexedTreeSnapshot = {
  version: string;
  extractedAt: string;
  steamBuild?: number;
  gameUpdated?: string;
  patchNotes?: string;
  changes?: string;
};

// See docs/research/2026-11-06-tree-data-refresh.md for the snapshot comparison.
const indexedTreeSnapshots: readonly IndexedTreeSnapshot[] = [
  {
    version: "0.5.5h",
    extractedAt: "2026-12-03T04:50:47.201Z",
    steamBuild: 26744644,
    gameUpdated: "2026-11-18",
    patchNotes: "https://www.pathofexile.com/forum/view-thread/4016665",
    changes: "Tree and icons match 0.5.5f",
  },
  {
    version: "0.5.5f",
    extractedAt: "2026-11-07T03:20:21.651Z",
    steamBuild: 26476662,
    gameUpdated: "2026-11-06",
    patchNotes: "https://www.pathofexile.com/forum/view-thread/4012719",
    changes: "42 nodes added · 52 connections added · 6 removed",
  },
  {
    version: "0.5.0",
    extractedAt: "2026-05-29T19:19:37.745Z",
    changes: "Baseline indexed",
  },
];

export const atlasTreeSnapshots = [
  {
    ...indexedTreeSnapshots.find(snapshot => snapshot.version === treeSummary.gameVersion),
    version: treeSummary.gameVersion,
    extractedAt: treeSummary.extractedAt,
  },
  ...indexedTreeSnapshots.filter(snapshot => snapshot.version !== treeSummary.gameVersion),
];

export function passiveHref(nodeId: string) {
  return `${optimizerHref}?${new URLSearchParams({ passive: nodeId })}`;
}
