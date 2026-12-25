import { publicAssetPath } from "../tree/publicAssetPaths";
import { indexedTreeSnapshots } from "./treeSnapshots";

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
// Latest published game patch: https://pathofexile2.com/community/post/24252
export const gameVersion = "1.0.1";
export const overviewHref = publicAssetPath("");
export const optimizerHref = publicAssetPath("skill-tree/");
export const monstersHref = publicAssetPath("monsters/");
export const puzzlesHref = publicAssetPath("puzzles/");
export const loreHref = publicAssetPath("lore/");

export const atlasPages = [
  { id: "overview", title: "Overview", href: overviewHref, terms: "path of exile 2 game atlas introduction" },
  { id: "optimizer", title: "Skill Tree Optimizer", href: optimizerHref, terms: "planner builds routes passive tree" },
  { id: "monsters", title: "Spectres", href: monstersHref, terms: "monsters bind spectre spirit reservation campaign leveling" },
  { id: "puzzles", title: "Puzzle Solver", href: puzzlesHref, terms: "act 5 eternal pantheon ring of statues clock arms sarcophagus" },
  { id: "lore", title: "Lore", href: loreHref, terms: "act 4 act 5 oriath twilight order kingsmarch dominus innocence elarus journals campaign story timeline" },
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
