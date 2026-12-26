import snapshot from "../../data/spectre-skills.json";
import motion from "../../data/spectre-motion.json";
import clearData from "../../data/spectre-clear.json";

import type { ActionEvidence, SpectreEvidence } from "./spectreEvidence";

type SkillConversion = { from: string; to: string; percent: number };
type HitRange = { type: string; min: number; max: number };
type ClearEvidence = { speed?: number; ballisticTarget?: boolean; lifetimeMs?: number; impactMs?: number };
const clearEntries: Record<string, ClearEvidence> = clearData.steamBuild === snapshot.steamBuild
  && clearData.gameVersion === snapshot.gameVersion ? clearData.entries : {};
export const medianProjectileSpeed = clearData.median;

export type CombatSkill = {
  name?: string;
  tags: string[];
  featured?: boolean;
  onDeath?: boolean;
  secondaryAction?: boolean;
  unverifiedCadence?: boolean;
  repeatRateUnverified?: boolean;
  bossAdditionalContactsUnverified?: boolean;
  noDirectDamage?: boolean;
  directDamage?: boolean;
  rangedAttack?: boolean;
  monsterSpark?: boolean;
  endsSummon?: boolean;
  projectileNova?: boolean;
  animationTiming?: boolean;
  animationCastMs?: number;
  // One multiplier per contact per clip. Some kits have two distinct combo effects.
  animationHits?: number[][];
  evidence?: ActionEvidence;
  clearEvidence?: ClearEvidence;
  animationCastChoicesMs?: number[];
  castMs?: number;
  attackMs?: number;
  cooldownMs?: number;
  minimumActionMs?: number;
  attackSpeedPercent?: number;
  storedUses?: number;
  attackDamagePercent?: number;
  attackHit?: boolean;
  spellHit?: {
    baseEffectiveness: number;
    incrementalEffectiveness: number;
    damageIncrementalEffectiveness: number;
    ranges: (HitRange & { scalesWithLevel: boolean })[];
  };
  conversion?: SkillConversion[];
  baseProjectiles?: number;
  projectileOverride?: number;
  extraProjectiles?: number;
  projectilePierces?: number;
  projectileAlwaysPierces?: boolean;
  projectileChains?: number;
  projectileBounces?: number;
  sameTargetIntervalMs?: number;
  projectileSpeedPercent?: number;
  durationMs?: number;
  secondaryDurationMs?: number;
  fuseMs?: number;
  grenadeBlast?: boolean;
  release?: { contactMs: number; clipMs: number };
  persistent?: {
    parts: { type: string; coefficient: number }[];
    baseEffectiveness: number; incrementalEffectiveness: number; damageIncrementalEffectiveness: number;
    durationMs: number;
  };
  areaRadiusDecimetres?: number;
  extraReachDecimetres?: number;
  increasedShockChancePercent?: number;
  moreShockChancePercent?: number;
  moreShockDamagePercent?: number;
  increasedShockMagnitudePercent?: number;
  oilMovementPercent?: number;
  oilExposurePercent?: number;
  corruptedBloodStacks?: number;
  corruptedBloodDamagePercent?: number;
  corruptedBloodDurationMs?: number;
  strike?: boolean;
  noPierce?: boolean;
  igniteChance?: number;
  igniteChanceIncrease?: number;
  igniteChanceMore?: number;
  igniteEffectMore?: number;
  alwaysIgnite?: boolean;
  neverIgnite?: boolean;
  chaosIgnites?: boolean;
  poisonChance?: number;
  poisonChanceIncrease?: number;
  poisonEffectMore?: number;
  poisonUsesDuration?: boolean;
  firePoisons?: boolean;
  leapMinDistance?: number;
  jumpMs?: number;
  sequenceMs?: number[];
  inferredImpact?: boolean;
};

type MotionRecord = { sequence?: number[]; contacts?: number[]; jumpMs?: number; impactMs?: number };
const motionEntries: Record<string, Record<string, MotionRecord>> =
  motion.steamBuild === snapshot.steamBuild ? motion.entries : {};
export const ailmentRules = snapshot.ailments;
export const supportRules = snapshot.supports;
const allyLife: Record<number, number> = snapshot.allyLifeByLevel;
export function minionLifeAt(lifePercent: number, level: number) {
  return Math.floor(allyLife[level] * lifePercent / 100);
}

// Float stats are normalized to per-minute coefficients in the extractor.
// Use the skill's own effectiveness, even for an action with a weapon hit.
export function persistentDamage(skill: CombatSkill, level?: number) {
  const effect = skill.persistent;
  if (!effect || !level || !allyLife[level]) return [];
  const base = snapshot.spellBaseEffectiveness * effect.baseEffectiveness
    * (1 + effect.incrementalEffectiveness * (level - 1)) * (1 + effect.damageIncrementalEffectiveness) ** (level - 1);
  return effect.parts.map(part => ({ type: part.type, perSecond: Math.round(part.coefficient * base) / 60 }));
}
export const autoSupportRules = snapshot.autoSupports;
export type RecoveryAttack = "single" | "double" | "combo";
export type RecoveryClip = { seconds: number; damage: number; contacts: number[] };
const leechResistance: Record<number, number> = snapshot.autoSupports.leech.resistance;
export function leechResistanceAt(level: number) {
  return leechResistance[Math.max(1, Math.min(100, Math.round(level)))];
}

export type SpectreSkill = CombatSkill & { name: string; parentAction?: CombatSkill };
type CombatSkillEntry = CombatSkill & { id: string };

const kits: Record<string, {
  effectIds: string[];
  additionalProjectilesAllowed?: boolean;
  increasedAreaAllowed?: boolean;
  grenadeRelease?: CombatSkill["release"];
  fireResistance?: number;
  physicalAttackLifeLeechPercent?: number;
  recoveryAttacks?: Record<RecoveryAttack, RecoveryClip>;
  animationCombo?: { effectId: string; hits: number[][] };
  animationCastMs?: Record<string, number>;
  animationCastChoicesMs?: Record<string, number[]>;
  detonationMelee?: boolean;
  linkedEffects?: Record<string, string>;
}> = snapshot.kits;
const skills: Record<string, CombatSkill> = snapshot.skills;

export const skillDataVersion = { gameVersion: snapshot.gameVersion, steamBuild: snapshot.steamBuild };
export const shockRules = snapshot.shock;
const ailmentThresholds: Record<number, number> = snapshot.ailmentThresholdByLevel;
export const ailmentThresholdAt = (level: number) => ailmentThresholds[level];

export const skillTypes = {
  melee: { label: "Melee attack", tags: ["Attack", "Melee"] },
  projectileAttack: { label: "Projectile attack", tags: ["Attack", "Projectile"] },
  projectileSpell: { label: "Projectile spell", tags: ["Spell", "Projectile"] },
  area: { label: "Area", tags: ["Area"] },
  movement: { label: "Movement skill", tags: ["Movement"] },
};

export function spectreKit(monsterId: string, evidence?: SpectreEvidence) {
  const kit = kits[monsterId.toLowerCase()];
  if (!kit) return;
  const { effectIds, animationCastMs, animationCastChoicesMs, ...modifiers } = kit;
  const combatSkills: CombatSkillEntry[] = effectIds.map(id => {
    const record = evidence?.actions?.[id];
    const skill = skills[id];
    const timing = motionEntries[monsterId.toLowerCase()]?.[id];
    const sequence = !record?.ms && !animationCastMs?.[id] && !record?.contacts && timing?.sequence;
    const contacts = sequence && timing?.contacts?.some(n => n > 1) ? timing.contacts : undefined;
    return {
      id, ...skill,
      ...(skill.grenadeBlast && !skill.onDeath && modifiers.grenadeRelease && { release: modifiers.grenadeRelease }),
      ...(skill.persistent && !skill.name && { name: skill.tags.includes("Projectile")
        ? `Persistent ${skill.persistent.parts[0].type} projectile` : "Burning nova" }),
      animationCastMs: animationCastMs?.[id] ?? record?.ms,
      animationCastChoicesMs: animationCastChoicesMs?.[id],
      ...(record && { evidence: record }),
      ...(clearEntries[id] && { clearEvidence: clearEntries[id] }),
      ...(id === "RiptideColdCombo" && record?.contacts && { name: "Cold combo" }),
      ...(record?.standalone && { secondaryAction: false, name: record.name }),
      ...(record?.weapon && { attackHit: true, name: record.name }),
      ...(record?.contacts && { animationHits: [record.contacts], bossAdditionalContactsUnverified: true }),
      ...(record?.castSpeed && skill.castMs && { castMs: Math.round(skill.castMs / (1 + record.castSpeed / 100)) }),
      ...(timing?.jumpMs && { jumpMs: timing.jumpMs, name: skill.name ?? "Leap" }),
      ...(sequence && {
        sequenceMs: sequence, animationCastMs: sequence.reduce((a, b) => a + b, 0) / sequence.length,
        evidence: { ...record, uncertainTime: false },
      }),
      ...(contacts && { animationHits: contacts.map(n => Array(n).fill(1)), bossAdditionalContactsUnverified: true }),
      ...(timing?.impactMs && { name: skill.name ?? "Tentacle impact", inferredImpact: true,
        attackHit: true, animationCastMs: timing.impactMs, evidence: { ...record, inferred: true } }),
    };
  });
  for (const action of combatSkills) {
    const target = action.evidence?.payload;
    const payload = target && combatSkills.find(skill => skill.id === target);
    if (!payload) continue;
    modifiers.linkedEffects = { ...modifiers.linkedEffects, [action.id]: payload.id };
    payload.name = action.evidence?.label;
    if (payload.tags.includes("Attack") && payload.attackDamagePercent) payload.attackHit = true;
    if (action.evidence?.launches) payload.projectileOverride = action.evidence.launches;
  }
  const parents = new Map(Object.entries(modifiers.linkedEffects ?? {}).map(([parent, effect]) =>
    [effect, combatSkills.find(skill => skill.id === parent)]));
  const skillDetails = combatSkills.filter((skill): skill is CombatSkillEntry & SpectreSkill => Boolean(skill.name))
    .map(skill => ({ ...skill, parentAction: parents.get(skill.id) }));
  skillDetails.sort((a, b) => Number(Boolean(a.onDeath)) - Number(Boolean(b.onDeath))
    || Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
  return { skills: skillDetails, combatSkills, ...modifiers };
}

export type SpectreKit = NonNullable<ReturnType<typeof spectreKit>>;

const attackDamageByLevel: Record<number, number> = snapshot.attackDamageByLevel;

export function parseSpectreLevel(value: string) {
  const level = Number(value);
  if (Number.isInteger(level) && level >= 1 && level <= 100) return level;
}

function convertHitRanges(ranges: HitRange[], conversions: readonly SkillConversion[] | undefined) {
  if (!conversions?.length) return ranges;
  const converted = new Map<string, HitRange>();
  for (const range of ranges) {
    const parts = conversions.filter(conversion => conversion.from === range.type);
    const percentConverted = parts.reduce((sum, part) => sum + part.percent, 0);
    const denominator = Math.max(100, percentConverted);
    for (const { to, percent } of [{ to: range.type, percent: 100 - percentConverted }, ...parts]) {
      if (percent <= 0) continue;
      const scale = percent / denominator;
      const output = converted.get(to) ?? { type: to, min: 0, max: 0 };
      output.min += range.min * scale;
      output.max += range.max * scale;
      converted.set(to, output);
    }
  }
  return [...converted.values()];
}

export function skillHitRanges(skill: CombatSkill, monsterDamagePercent: number, level: number | undefined): HitRange[] {
  if (level === undefined || !attackDamageByLevel[level]) return [];
  if (skill.spellHit) {
    const { baseEffectiveness, incrementalEffectiveness, damageIncrementalEffectiveness, ranges } = skill.spellHit;
    const levelsAboveOne = level - 1;
    const effectiveness = snapshot.spellBaseEffectiveness * baseEffectiveness
      * (1 + incrementalEffectiveness * levelsAboveOne) * (1 + damageIncrementalEffectiveness) ** levelsAboveOne;
    const baseRanges = ranges.map(({ type, min, max, scalesWithLevel }) => ({
      type, min: scalesWithLevel ? min * effectiveness : min, max: scalesWithLevel ? max * effectiveness : max,
    }));
    return convertHitRanges(baseRanges, skill.conversion);
  }
  if (!skill.attackHit) return [];

  const average = attackDamageByLevel[level] * (monsterDamagePercent / 100) * ((skill.attackDamagePercent ?? 100) / 100);
  // The reviewed basic attacks and grenades use the standard ±20% attack roll.
  return convertHitRanges([{ type: "physical", min: average * 0.8, max: average * 1.2 }], skill.conversion);
}
