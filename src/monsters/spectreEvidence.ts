import snapshot from "../../data/spectre-evidence.json";
import { skillDataVersion } from "./spectreSkills";

export type MovementMode = "base" | "run" | "walk";
export type Stance = { speed: number; transitionMs?: number };
export type ActionEvidence = {
  ms?: number;
  contacts?: number[];
  uncertainTime?: boolean;
  inferred?: boolean;
  otherClip?: number;
  castSpeed?: number;
  weapon?: boolean;
  standalone?: boolean;
  launches?: number;
  name?: string;
  payload?: string;
  label?: string;
  rangePercent?: number;
  radiusPercent?: number;
  baseReach?: number;
  distributed?: boolean;
};
export type SpectreEvidence = {
  run?: Stance;
  walk?: Stance;
  stanceGap?: boolean;
  actions?: Record<string, ActionEvidence>;
  unchecked?: number;
  noHit?: boolean;
};

// A new Steam snapshot must never silently reuse a previous patch's animations.
const records: Record<string, SpectreEvidence> = snapshot.entries;
export function spectreEvidence(id: string) {
  return snapshot.steamBuild === skillDataVersion.steamBuild && snapshot.gameVersion === skillDataVersion.gameVersion
    ? records[id.toLowerCase()] : undefined;
}
