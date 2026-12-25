import { createUpgradeSession, type RankMessage } from "./upgradeSession";

const rank = createUpgradeSession(reply => self.postMessage(reply));
self.onmessage = ({ data }: MessageEvent<RankMessage>) => rank(data);
