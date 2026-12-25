import type { BuildGoalsOptimizeRequest } from "./buildGoalsOptimizer";
import { compareSplitPersonality } from "./splitPersonalityOptimizer";

self.onmessage = ({ data }: MessageEvent<{ request: BuildGoalsOptimizeRequest; replan: boolean }>) => {
  try {
    self.postMessage({ comparison: compareSplitPersonality(data.request, data.replan) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Could not compare jewel routes." });
  }
};
