import { rankUpgrades, type UpgradeRequest } from "./recommendedUpgrades";

self.onmessage = ({ data }: MessageEvent<UpgradeRequest>) => {
  try {
    self.postMessage(rankUpgrades(data));
  } catch (error) {
    self.postMessage({ upgrades: [], error: error instanceof Error ? error.message : "Could not rank upgrades." });
  }
};
