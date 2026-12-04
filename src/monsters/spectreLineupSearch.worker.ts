import type { Spectre } from "./spectreCatalog";
import { findBestLineups } from "./spectreLineups";

export type LineupSearchRequest = {
  candidates: Spectre[];
  budget: number;
  reservationEfficiency: number;
};

export type LineupSearchResult = ReturnType<typeof findBestLineups>;

self.onmessage = ({ data }: MessageEvent<LineupSearchRequest>) => {
  const { candidates, budget, reservationEfficiency } = data;
  self.postMessage(findBestLineups(candidates, budget, reservationEfficiency) satisfies LineupSearchResult);
};
