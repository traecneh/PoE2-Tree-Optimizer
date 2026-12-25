type IndexedTreeSnapshot = {
  version: string;
  extractedAt: string;
  steamBuild?: number;
  gameUpdated?: string;
  patchNotes?: string;
  changes?: string;
};

// The atlas and local review command share the published snapshot metadata.
export const indexedTreeSnapshots: readonly IndexedTreeSnapshot[] = [
  {
    version: "1.0.1",
    extractedAt: "2026-12-25T05:44:36.314Z",
    steamBuild: 27643583,
    gameUpdated: "2026-12-23",
    patchNotes: "https://pathofexile2.com/community/post/24252",
    changes: "15 nodes added · 1 removed · Path Seeker choices updated",
  },
  {
    version: "1.0.0",
    extractedAt: "2026-12-11T12:06:57.987Z",
    steamBuild: 27308842,
    gameUpdated: "2026-12-11",
    patchNotes: "https://pathofexile2.com/community/post/683",
    changes: "Duelist and Shadow · 504 nodes added · 130 removed",
  },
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
