import snapshot from "../../data/spectres.json";
import { supportMerit, type SupportGoal } from "./spectreSupportSearch";
import type { CombatOptions } from "./spectreEffects";
import { skillDataVersion, skillTypes, spectreKit, type SpectreKit } from "./spectreSkills";
import { spectreEvidence, type MovementMode, type SpectreEvidence } from "./spectreEvidence";
import { defaultMovementMode, movementScenario, scoreSpectre, type SpectreViability } from "./spectreViability";

export type Encounter = {
  name: string;
  act?: number;
  stage?: "endgame" | "encounter";
  areaLevel?: number;
  encounter?: string;
  sourceUrl?: string;
};

export type Spectre = {
  id: string;
  name: string;
  variant?: string;
  role: string;
  skills: string;
  encounters: Encounter[];
  spirit: number;
  life: number;
  damage: number;
  attackTimeMs: number;
  movementSpeed: number;
  movementTags: string[];
  monsterId: string;
  captureUnverified?: boolean;
  spectreId?: string;
  alternateMonsterIds?: string[];
  sourceUrl: string;
  kit?: SpectreKit;
  evidence?: SpectreEvidence;
  movementMode?: MovementMode;
  options?: CombatOptions;
  potential?: { mask: number; goal: SupportGoal; tested: number };
  viability: SpectreViability;
};

const matchingSkillSnapshot = snapshot.gameVersion === skillDataVersion.gameVersion
  && snapshot.steamBuild === skillDataVersion.steamBuild;

export const catalog: {
  gameVersion: string;
  steamBuild: number;
  coverage: typeof snapshot.coverage;
  entries: Spectre[];
} = {
  ...snapshot,
  entries: snapshot.entries.map(entry => {
    const id = entry.spectreId ?? entry.monsterId;
    const evidence = matchingSkillSnapshot ? spectreEvidence(id) : undefined;
    const spectre = {
      ...entry,
      evidence,
      movementMode: defaultMovementMode,
      kit: matchingSkillSnapshot ? spectreKit(id, evidence) : undefined,
      encounters: entry.encounters.map(area => ({ ...area, stage: encounterStage("stage" in area ? area.stage : undefined) })),
    };
    return { ...spectre, viability: scoreSpectre(spectre) };
  }),
};

function encounterStage(value: string | undefined): Encounter["stage"] {
  if (value === undefined || value === "endgame" || value === "encounter") return value;
  throw new Error(`Unknown spectre encounter stage: ${value}`);
}

// Only alternate stances need inferred labels. Use the usual lower bounds
// observed in the 1.0.1 catalog and keep authored tags for base speeds.
const speeds = [
  ["very_fast_movement", "Very fast", 49],
  ["fast_movement", "Fast", 38],
  ["medium_movement", "Medium", 29],
  ["slow_movement", "Slow", 21],
  ["very_slow_movement", "Very slow", 0],
] as const;

export const movementLabels = speeds.map(([, label]) => label);
export const roles = [...new Set(catalog.entries.map(entry => entry.role))].sort();
export const sortOptions = {
  encounter: "Earliest encounter",
  viability: "Highest Overall score",
  clear: "Highest Clear score",
  boss: "Highest Bossing score",
  name: "Name (A–Z)",
  spirit: "Lowest Spirit cost",
  life: "Highest base life",
  damage: "Highest base damage",
  movement: "Fastest movement",
} as const;

export const availabilityOptions = {
  all: "All locations",
  act1: "Through Act 1",
  act2: "Through Act 2",
  act3: "Through Act 3",
  act4: "Through Act 4",
  act5: "Through Act 5",
  act6: "Through Act 6",
  endgame: "Maps and endgame",
  encounter: "Special encounters",
} as const;

export type SpectreVisibility = {
  hideUnverified: boolean;
  hideUnverifiedCaptures: boolean;
  hideSlower: boolean;
};

export const defaultSpectreVisibility: SpectreVisibility = {
  hideUnverified: true,
  hideUnverifiedCaptures: true,
  hideSlower: true,
};

export type SpectreFilters = SpectreVisibility & {
  query: string;
  availability: keyof typeof availabilityOptions;
  role: string;
  movement: string;
  skillType: "" | keyof typeof skillTypes;
  affordable: boolean;
  budget: number | undefined;
  sort: keyof typeof sortOptions;
};

function movementBand(spectre: Spectre) {
  const { mode, speed } = movementScenario(spectre);
  return mode === "base"
    ? speeds.find(([tag]) => spectre.movementTags.includes(tag))
    : speeds.find(([, , minimum]) => speed >= minimum);
}

export function movementLabel(spectre: Spectre) {
  return movementBand(spectre)?.[1] ?? "Unclassified";
}

export function isSpectreVisible(spectre: Spectre, { hideUnverified, hideUnverifiedCaptures, hideSlower }: SpectreVisibility) {
  return (!hideUnverifiedCaptures || !spectre.captureUnverified)
    && (!hideUnverified || spectre.encounters.length > 0)
    && (!hideSlower || !["Medium", "Slow", "Very slow"].includes(movementLabel(spectre)));
}

export function parseSpirit(value: string): number | undefined {
  const budget = Number(value);
  if (value.trim() && Number.isSafeInteger(budget) && budget >= 0) return budget;
}

export function spiritCapacity(budget: number, cost: number) {
  return { copies: Math.floor(budget / cost), forNext: cost - budget % cost };
}

const stageRanks = { endgame: 7, encounter: 8 };

function encounterRank(area: Encounter | undefined) {
  return area?.act ?? (area?.stage ? stageRanks[area.stage] : 9);
}

function compareEncounters(a: Encounter | undefined, b: Encounter | undefined) {
  return encounterRank(a) - encounterRank(b) || (a?.areaLevel ?? 0) - (b?.areaLevel ?? 0);
}

const comparators: Record<Exclude<SpectreFilters["sort"], "encounter">, (a: Spectre, b: Spectre) => number> = {
  viability: (a, b) => b.viability.score - a.viability.score,
  clear: (a, b) => b.viability.combat.clear.score - a.viability.combat.clear.score,
  boss: (a, b) => b.viability.combat.boss.score - a.viability.combat.boss.score,
  name: (a, b) => a.name.localeCompare(b.name),
  spirit: (a, b) => a.viability.spiritCost - b.viability.spiritCost || a.spirit - b.spirit,
  life: (a, b) => b.life - a.life,
  damage: (a, b) => b.damage - a.damage,
  movement: (a, b) => movementScenario(b).speed - movementScenario(a).speed,
};

export function encounterLabel(area: Encounter) {
  const stage = area.act ? `Act ${area.act}`
    : area.stage === "endgame" ? "Endgame"
    : "Special encounter";
  return [stage, area.areaLevel ? `area level ${area.areaLevel}` : "", area.encounter,
    area.sourceUrl ? "community report" : ""].filter(Boolean).join(" · ");
}

export function visibleEncounters(entry: Spectre, availability: SpectreFilters["availability"]) {
  switch (availability) {
    case "all": return entry.encounters;
    case "endgame": return entry.encounters.filter(area => area.stage === "endgame");
    case "encounter": return entry.encounters.filter(area => area.stage === "encounter" || area.encounter);
    default: return entry.encounters.filter(area => area.act !== undefined && area.act <= Number(availability.slice(3)));
  }
}

// Group after filtering and ranking so each name leads with its best matching
// variant for the chosen order. Lineup search still gets every matching ID.
export function groupSpectres(ranked: readonly Spectre[], groupNames: boolean) {
  if (!groupNames) return ranked.map(entry => [entry]);
  const groups = new Map<string, Spectre[]>();
  for (const entry of ranked) {
    const matches = groups.get(entry.name);
    if (matches) matches.push(entry);
    else groups.set(entry.name, [entry]);
  }
  return [...groups.values()];
}

export function filterSpectres(entries: readonly Spectre[], filters: SpectreFilters) {
  const words = filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searchIds = words[0]?.startsWith("metadata/");
  return entries.flatMap(entry => {
    if (!isSpectreVisible(entry, filters)) return [];
    if (filters.role && filters.role !== entry.role) return [];
    if (filters.movement && filters.movement !== movementLabel(entry)) return [];
    if (filters.skillType) {
      const { tags } = skillTypes[filters.skillType];
      if (!entry.kit?.skills.some(skill => !skill.onDeath && tags.every(tag => skill.tags.includes(tag)))) return [];
    }
    if (filters.affordable && filters.budget !== undefined && entry.viability.spiritCost > filters.budget) return [];
    const encounters = visibleEncounters(entry, filters.availability);
    const encounter = encounters[0];
    if (!encounter && filters.availability !== "all") return [];

    if (!words.length) return [{ entry, encounter }];
    const band = movementBand(entry);
    const movementTags = movementScenario(entry).mode === "base" ? entry.movementTags : [band?.[0]];
    const haystack = [
      entry.name, entry.variant, entry.role, entry.skills, band?.[1] ?? "Unclassified", ...movementTags,
      ...(entry.kit?.skills.flatMap(skill => [skill.name, ...skill.tags,
        ...(skill.conversion?.map(({ to }) => to) ?? []), (skill.corruptedBloodStacks || skill.corruptedBloodDamagePercent) ? "Corrupted Blood" : "",
        skill.oilExposurePercent ? "Elemental Exposure" : ""]) ?? []),
      entry.kit?.physicalAttackLifeLeechPercent ? "Life Leech" : "",
      ...(searchIds ? [entry.monsterId, entry.spectreId, ...(entry.alternateMonsterIds ?? [])] : []),
      ...encounters.map(area => `${area.name} ${encounterLabel(area)}`),
    ].join(" ").toLowerCase();
    return words.every(word => haystack.includes(word)) ? [{ entry, encounter }] : [];
  }).sort((a, b) => (filters.sort === "encounter" ? 0 : comparators[filters.sort](a.entry, b.entry))
    || (a.entry.potential && b.entry.potential && (filters.sort === "viability" || filters.sort === "clear" || filters.sort === "boss")
      ? supportMerit(b.entry.viability, filters.sort) - supportMerit(a.entry.viability, filters.sort) : 0)
    || compareEncounters(a.encounter, b.encounter) || a.entry.name.localeCompare(b.entry.name))
    .map(result => result.entry);
}
