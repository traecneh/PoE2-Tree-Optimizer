import { bestCycle, type CycleSettings } from "./spectreCycle";
import type { SearchInput, SupportSearch } from "./spectreSupportSearch";

export type CycleRequest = { entry: SearchInput; config: SupportSearch; settings: CycleSettings };
self.onmessage = ({ data }: MessageEvent<CycleRequest>) => {
  self.postMessage(bestCycle(data.entry, data.config, data.settings));
  self.close();
};
