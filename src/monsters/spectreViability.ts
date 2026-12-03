import type { Spectre } from "./spectreCatalog";
import { ailmentThresholdAt, shockRules, skillHitRanges, type CombatSkill } from "./spectreSkills";

export const viabilityLevel = 65;
export const defaultSpiritBudget = 300;
export const clearWindowSeconds = 5;
export const clearPackSize = 8;
export const bossWindowSeconds = 8;
const defaultBossCadence = { windowSeconds: bossWindowSeconds, burstUse: 1 };

const actionLabels: Record<string, string> = {
  MPWAzmeriPictBowSnipe: "Piercing Shot",
  AzmeriPictBowRainOfSpores: "Rain of Spores",
};

type ScoreInput = Omit<Spectre, "viability">;
type CandidateSkill = CombatSkill & { id: string };
type Reach = "close" | "ranged" | "gapCloser";

// At the catalog's median Medium speed (32), a close-range attacker spends
// about half of Clear in range. Bossing assumes shorter repositioning.
const movementPressure = {
  clear: { close: 32, ranged: 28, gapCloser: 25 },
  boss: { close: 24, ranged: 22, gapCloser: 18 },
};
const inRangeFloor = { clear: 0.05, boss: 0.15 };

function movementUptime(speed: number, reach: Reach, clear: boolean) {
  const scenario = clear ? "clear" : "boss";
  const pace = Math.max(0, speed) / movementPressure[scenario][reach];
  const floor = inRangeFloor[scenario];
  return 1 - (1 - floor) / (1 + pace ** 4);
}

function attackReach(action: CombatSkill, damage: CombatSkill): Reach {
  if (action.tags.includes("Movement")) return "gapCloser";
  if (!damage.tags.includes("Melee") && (damage.rangedAttack || damage.tags.includes("Projectile"))) return "ranged";
  return "close";
}

function category(label: string, max: number, fraction: number, reason: string) {
  return { label, max, points: Math.round(Math.min(1, Math.max(0, fraction)) * max), reason };
}

function hitAverages(skill: CombatSkill, damagePercent: number) {
  return skillHitRanges(skill, damagePercent, viabilityLevel).reduce((totals, { type, min, max }) => {
    const hit = (min + max) / 2;
    return { total: totals.total + hit, lightning: totals.lightning + (type === "lightning" ? hit : 0) };
  }, { total: 0, lightning: 0 });
}

const baseAttack: CombatSkill = { tags: ["Attack"], attackHit: true };
const attackReference = hitAverages(baseAttack, 100).total;
// Spell and attack sources have different extracted hit scales. Normalize within each family.
const spellReference = hitAverages({ tags: [], spellHit: {
  baseEffectiveness: 1, incrementalEffectiveness: 0.1, damageIncrementalEffectiveness: 0.0175,
  ranges: [{ type: "lightning", min: 0.5, max: 1.5, scalesWithLevel: true }],
} }, 100).total;

function projectileCount(skill: CombatSkill) {
  return skill.projectileOverride ?? Math.max(1, (skill.baseProjectiles ?? 1) + (skill.extraProjectiles ?? 0));
}

function hitProfile(skill: CandidateSkill, damageSkill: CandidateSkill, spectre: ScoreInput, sparkVolley: number) {
  if (damageSkill.noDirectDamage) return;
  const knownAttack = damageSkill.tags.includes("Attack") && (damageSkill.attackDamagePercent ?? 0) > 0;
  const hit = hitAverages(knownAttack ? { ...damageSkill, attackHit: true } : damageSkill, spectre.damage);
  if (!(hit.total > 0)) return;

  const projectile = damageSkill.tags.includes("Projectile");
  const projectiles = projectile ? projectileCount(damageSkill) : 1;
  // Radius is in decimetres. Use one enemy per four square metres in the pack scenario.
  const radius = (damageSkill.areaRadiusDecimetres ?? 0) / 10;
  const footprint = Math.PI * radius ** 2 / 4;
  const nativeNova = skill.monsterSpark && sparkVolley > projectiles;
  const packTargets = Math.min(clearPackSize, Math.max(1, footprint, nativeNova ? sparkVolley : projectiles));
  const rehit = damageSkill.sameTargetIntervalMs && damageSkill.durationMs
    ? Math.min(projectiles, Math.max(1, Math.ceil(damageSkill.durationMs / damageSkill.sameTargetIntervalMs))) : 1;
  const combo = spectre.kit?.animationCombo;
  const animations = combo?.effectId === skill.id ? combo.hits : [];
  const meanContacts = animations.length ? animations.flat().length / animations.length : 1;
  const damagePerUse = animations.length ? animations.flat().reduce((sum, multiplier) => sum + multiplier, 0) / animations.length : 1;
  const firstContactDamage = damageSkill.bossAdditionalContactsUnverified && animations.length
    ? animations.reduce((sum, [first]) => sum + first, 0) / animations.length : undefined;

  return {
    name: damageSkill.name ?? actionLabels[damageSkill.id] ?? ["Unnamed", damageSkill.spellHit?.ranges[0]?.type,
      projectile && "projectile", damageSkill.spellHit ? "spell" : "attack"].filter(Boolean).join(" "),
    normalizedHit: hit.total / (damageSkill.spellHit ? spellReference : attackReference),
    lightning: hit.lightning * Math.max(0, 1 + (damageSkill.moreShockDamagePercent ?? 0) / 100),
    shockChanceMultiplier: Math.max(0, 1 + (damageSkill.increasedShockChancePercent ?? 0) / 100)
      * Math.max(0, 1 + (damageSkill.moreShockChancePercent ?? 0) / 100),
    shockMagnitudeBonus: damageSkill.increasedShockMagnitudePercent ?? 0,
    packTargets, bossHits: rehit, meanContacts, damagePerUse, firstContactDamage,
    combo: animations.length > 0,
    reach: attackReach(skill, damageSkill),
    footprintNote: nativeNova ? "Spark Nova footprint at the primary cast cadence" : undefined,
  };
}

type HitProfile = NonNullable<ReturnType<typeof hitProfile>>;

function attackProfile(skill: CandidateSkill, spectre: ScoreInput, sparkVolley: number, payload?: CandidateSkill) {
  const damage = hitProfile(skill, payload ?? skill, spectre, sparkVolley);
  if (!damage) return;
  const actionDealsAttackDamage = skill.tags.includes("Attack") && (skill.attackDamagePercent ?? 0) > 0;
  const attackTime = skill.attackMs ?? (skill.attackHit || actionDealsAttackDamage ? spectre.attackTimeMs : 0);
  const action = skill.animationCastMs ?? skill.castMs ?? (attackTime / Math.max(0.1, 1 + (skill.attackSpeedPercent ?? 0) / 100));
  if (!(action > 0)) return;

  // The parent can have its own hit. Both hits use a single action interval and reserve animation time once.
  const parentHit = payload ? hitProfile(skill, skill, spectre, sparkVolley) : undefined;
  return {
    name: damage.name,
    hits: parentHit ? [damage, parentHit] : [damage],
    actionTime: Math.max(500, action, skill.minimumActionMs ?? 0, payload?.minimumActionMs ?? 0) / 1000,
    cooldown: (skill.cooldownMs ?? 0) / 1000,
    fuse: (skill.fuseMs ?? 0) / 1000,
    endsSummon: Boolean(skill.endsSummon || payload?.endsSummon),
    repeatRateUnverified: Boolean(skill.repeatRateUnverified || payload?.repeatRateUnverified),
    animationTiming: Boolean(skill.animationTiming),
    reach: damage.reach,
    packTargets: Math.max(damage.packTargets, parentHit?.packTargets ?? 0),
    combo: damage.combo,
    footprintNote: damage.footprintNote,
  };
}

type AttackProfile = NonNullable<ReturnType<typeof attackProfile>>;

function baseDamageProfile(spectre: ScoreInput): AttackProfile {
  return {
    name: "Base attack estimate",
    actionTime: Math.max(500, spectre.attackTimeMs || 1500) / 1000, cooldown: 0,
    fuse: 0,
    endsSummon: false, animationTiming: false, repeatRateUnverified: false,
    packTargets: 1, combo: false, reach: "close", footprintNote: undefined,
    hits: [{
      name: "Base attack estimate", normalizedHit: spectre.damage / 100,
      lightning: 0, shockChanceMultiplier: 0, shockMagnitudeBonus: 0,
      packTargets: 1, bossHits: 1, meanContacts: 1, damagePerUse: 1, firstContactDamage: undefined,
      combo: false, reach: "close", footprintNote: undefined,
    }],
  };
}

function shockRate(hit: HitProfile, baseHitRate: number) {
  const threshold = ailmentThresholdAt(viabilityLevel);
  if (!(hit.lightning > 0 && baseHitRate > 0 && threshold > 0)) return 0;
  return baseHitRate * Math.min(1, shockRules.chanceScale * (hit.lightning / threshold) ** shockRules.chanceExponent
    * hit.shockChanceMultiplier);
}

function shockUptime(rate: number, packWindow: boolean) {
  // Independent hit opportunities share one Shock. A Poisson approximation handles fractional hit rates.
  const duration = shockRules.durationSeconds;
  if (!packWindow) return -Math.expm1(-rate * duration);
  if (!rate) return 0;
  const start = Math.min(clearWindowSeconds, duration);
  const ramp = start + Math.expm1(-rate * start) / rate;
  const sustained = (clearWindowSeconds - start) * -Math.expm1(-rate * duration);
  return Math.max(0, (ramp + sustained) / clearWindowSeconds);
}

function actionDelivery(skill: AttackProfile, copies: number, movementSpeed: number, clear: boolean, windowSeconds: number) {
  const interval = Math.max(skill.actionTime, Math.min(skill.cooldown, windowSeconds));
  const arrival = clear ? Math.max(0, 1 - skill.fuse / clearWindowSeconds) : 1;
  const landsInWindow = skill.actionTime + skill.fuse <= windowSeconds;
  const useRate = skill.endsSummon ? Number(clear && landsInWindow) / clearWindowSeconds
    : Number(landsInWindow) * arrival / interval;
  const attackUptime = movementUptime(movementSpeed, skill.reach, clear);
  const delivery = { contactsPerSecond: 0, damageRate: 0, shockRate: 0, weightedShockMagnitude: 0 };
  for (const hit of skill.hits) {
    const firstContactDamage = clear ? undefined : hit.firstContactDamage;
    const contacts = firstContactDamage === undefined ? hit.meanContacts : 1;
    const damagePerUse = firstContactDamage ?? hit.damagePerUse;
    const bossHits = firstContactDamage === undefined ? hit.bossHits : 1;
    const cover = clear ? clearPackSize * (1 - (1 - hit.packTargets / clearPackSize) ** copies) : copies * bossHits;
    const baseHitRate = cover * useRate * movementUptime(movementSpeed, hit.reach, clear);
    const rate = shockRate(hit, baseHitRate * damagePerUse / (clear ? clearPackSize : 1));
    delivery.contactsPerSecond += baseHitRate * contacts;
    delivery.damageRate += hit.normalizedHit * baseHitRate * damagePerUse;
    delivery.shockRate += rate;
    delivery.weightedShockMagnitude += rate * shockRules.baseMagnitude * Math.max(0, 1 + hit.shockMagnitudeBonus / 100);
  }
  return {
    ...delivery,
    skill: skill.name,
    packTargets: skill.packTargets, interval, fuse: skill.fuse, attackUptime,
    endsSummon: skill.endsSummon, animationTiming: skill.animationTiming,
    combo: skill.combo, footprintNote: clear ? skill.footprintNote : undefined,
    bossFirstContactOnly: !clear && skill.hits.some(hit => hit.firstContactDamage !== undefined),
    actionShare: skill.actionTime / interval,
  };
}

function rotationDelivery(main: ReturnType<typeof actionDelivery>, clear: boolean, burst?: ReturnType<typeof actionDelivery>, burstUse = 1) {
  const burstShare = (burst?.actionShare ?? 0) * burstUse;
  const mainShare = 1 - burstShare;
  const damageRate = main.damageRate * mainShare + (burst?.damageRate ?? 0) * burstUse;
  const rate = main.shockRate * mainShare + (burst?.shockRate ?? 0) * burstUse;
  const uptime = shockUptime(rate, clear);
  const magnitude = rate > 0
    ? (main.weightedShockMagnitude * mainShare + (burst?.weightedShockMagnitude ?? 0) * burstUse) / rate : 0;
  const shockBonus = uptime * magnitude;
  return {
    ...main,
    contactsPerSecond: main.contactsPerSecond * mainShare + (burst?.contactsPerSecond ?? 0) * burstUse,
    attackUptime: main.attackUptime * mainShare + (burst?.attackUptime ?? 0) * burstShare,
    shockUptime: uptime, shockBonus, output: damageRate * (1 + shockBonus),
    bossFirstContactOnly: main.bossFirstContactOnly || (burst?.bossFirstContactOnly ?? false),
    openingSkill: burst?.skill,
  };
}

export function scoreSpectre(spectre: ScoreInput, budget = defaultSpiritBudget, bossCadence = defaultBossCadence) {
  const active = spectre.kit?.combatSkills.filter(skill => !skill.onDeath) ?? [];
  const copies = Math.floor(budget / spectre.spirit);
  const novaFootprint = Math.max(1, ...active.filter(skill => skill.monsterSpark && skill.projectileNova).map(projectileCount));
  const links = spectre.kit?.linkedEffects ?? {};
  const payloads = new Set(active.map(skill => links[skill.id]).filter(Boolean));
  const profiles = active.flatMap(skill => {
    if (skill.secondaryAction || skill.unverifiedCadence || payloads.has(skill.id)
      || (spectre.kit?.detonationMelee && skill.id === "MeleeAtAnimationSpeed")) return [];
    const link = links[skill.id];
    const profile = attackProfile(skill, spectre, novaFootprint, link ? active.find(effect => effect.id === link) : undefined);
    return profile ? [profile] : [];
  });
  const basis = profiles.length ? "Extracted skill model" : "Base damage estimate";
  const best = (clear: boolean) => {
    const eligible = clear ? profiles : profiles.filter(profile => !profile.repeatRateUnverified);
    const candidates = eligible.length ? eligible : [baseDamageProfile(spectre)];
    const windowSeconds = clear ? clearWindowSeconds : bossCadence.windowSeconds;
    const actions = candidates.map(skill => actionDelivery(skill, copies, spectre.movementSpeed, clear, windowSeconds));
    const repeatable = actions.filter((action, index) => {
      const { cooldown, actionTime } = candidates[index];
      return cooldown <= actionTime && !action.endsSummon;
    });
    const openers = actions.filter((action, index) => candidates[index].cooldown && !action.endsSummon && action.actionShare < 1);
    const standalone = actions.map(action => rotationDelivery(action, clear));
    const burstUse = clear ? 1 : bossCadence.burstUse;
    const rotations = burstUse > 0
      ? repeatable.flatMap(main => openers.map(opener => rotationDelivery(main, clear, opener, burstUse))) : [];
    return [...standalone, ...rotations].reduce((highest, candidate) => candidate.output > highest.output ? candidate : highest);
  };
  const clear = best(true);
  const boss = best(false);

  const activeLineup = copies > 0;
  const moving = active.some(skill => skill.tags.includes("Movement"));
  const leech = Boolean(spectre.kit?.physicalAttackLifeLeechPercent);
  const exposure = active.some(skill => skill.oilExposurePercent);
  const corruptedBlood = active.some(skill => skill.corruptedBloodStacks);
  // Per-copy Spirit is already accounted for in lineup damage. Only count its effect once.
  const shared = [
    category("Mobility", 15, activeLineup ? (spectre.movementSpeed + (moving ? 6 : 0)) / 60 : 0,
      `Base movement ${spectre.movementSpeed}${moving ? " · movement skill" : ""}`),
    category("Survivability", 10, activeLineup ? spectre.life / 350 + (leech ? 0.1 : 0) : 0,
      `${spectre.life}% base life${leech ? " · life leech" : ""}`),
    category("Utility", 5, activeLineup ? (exposure ? 0.7 : 0) + (corruptedBlood ? 0.35 : 0) : 0,
      [exposure && "Elemental Exposure", corruptedBlood && "Corrupted Blood"].filter(Boolean).join(" · ") || "Other debuffs not modeled"),
  ];
  const clearStrength = clear.output / (10 + clear.output);
  const bossStrength = boss.output / (8 + boss.output);
  const categories = [
    category("Clear delivery", 35, clearStrength, `${actionNames(clear)} · ${clear.contactsPerSecond.toFixed(2)} pack contacts/s`),
    category("Boss delivery", 35, bossStrength, `${actionNames(boss)} · ${boss.contactsPerSecond.toFixed(2)} hits/s`),
    ...shared,
  ];
  const sharedPoints = shared.reduce((sum, item) => sum + item.points, 0);
  return {
    score: categories.reduce((sum, item) => sum + item.points, 0), categories, basis, copies, budget,
    combat: {
      clear: { ...clear, score: sharedPoints + Math.round(70 * clearStrength) },
      boss: { ...boss, score: sharedPoints + Math.round(70 * bossStrength) },
    },
  };
}

function actionNames(scene: ReturnType<typeof rotationDelivery>) {
  return scene.openingSkill ? `${scene.skill} + ${scene.openingSkill}` : scene.skill;
}

export type SpectreViability = ReturnType<typeof scoreSpectre>;
