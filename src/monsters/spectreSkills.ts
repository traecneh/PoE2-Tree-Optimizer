import snapshot from "../../data/spectre-skills.json";

type SkillConversion = { from: string; to: string; percent: number };
type HitRange = { type: string; min: number; max: number };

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
};

export type SpectreSkill = CombatSkill & { name: string; parentAction?: CombatSkill };
type CombatSkillEntry = CombatSkill & { id: string };

const kits: Record<string, {
  effectIds: string[];
  additionalProjectilesAllowed?: boolean;
  increasedAreaAllowed?: boolean;
  physicalAttackLifeLeechPercent?: number;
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

export function spectreKit(monsterId: string) {
  const kit = kits[monsterId.toLowerCase()];
  if (!kit) return;
  const { effectIds, animationCastMs, animationCastChoicesMs, ...modifiers } = kit;
  const combatSkills: CombatSkillEntry[] = effectIds.map(id => ({
    id, ...skills[id], animationCastMs: animationCastMs?.[id], animationCastChoicesMs: animationCastChoicesMs?.[id],
  }));
  const parents = new Map(Object.entries(kit.linkedEffects ?? {}).map(([parent, effect]) =>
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
