import { catalog } from "./spectreCatalog";
import { bestSupports, type SupportResult, type SupportSearch } from "./spectreSupportSearch";

export type PotentialRequest = { indices: number[]; config: SupportSearch };
export type PotentialResponse = { index: number; result: SupportResult };
self.onmessage = ({ data: { indices, config } }: MessageEvent<PotentialRequest>) => {
  for (const index of indices) {
    self.postMessage({ index, result: bestSupports(catalog.entries[index], config) } satisfies PotentialResponse);
  }
  self.close();
};
