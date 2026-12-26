import type { Spectre } from "./spectreCatalog";
import { ailmentThresholdAt, supportRules, shockRules, skillHitRanges, type CombatSkill } from "./spectreSkills";
import { spectreSpiritCost } from "./spectreSpirit";
import { addDelivery, applyEffects, effectOutput, hitEffects, type DamageDelivery } from "./spectreEffects";
export type { DamageDelivery } from "./spectreEffects";

export const viabilityLevel = 65;
export const defaultSpiritBudget = 450;
export const defaultMovementMode = "run" as const;
export const clearWindowSeconds = 5;
export const clearPackSize = 8;
export const bossWindowSeconds = 8;
const defaultBossCadence = { windowSeconds: bossWindowSeconds, burstUse: 1 };
// The inherent Spectre bonus from the 0.3.0 patch notes applies to modeled
// hits. Keep it out of the extracted base hits and the normalization references.
const spectreDamageMultiplier = 1.25;

const actionLabels: Record<string, string> = {
  MPSBeastHellscapeDemonBossSpray: "Projectile spray",
  GABruteSpearThrust: "Spear thrust",
  GSShrikeScreech: "Screech",
  MPACannibalSpearThrow: "Spear throw",
  MPSBloodfeverBloodPustule: "Blood pustule",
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

export function movementScenario(spectre: Pick<Spectre, "movementMode" | "movementSpeed" | "evidence">) {
  const mode = spectre.movementMode ?? defaultMovementMode;
  const base = spectre.movementSpeed;
  const stance = mode === "base" ? undefined : spectre.evidence?.[mode];
  // Base speed is always available. A fallback doesn't pay a stance switch.
  if (stance && (mode === "run" ? stance.speed > base : stance.speed < base)) {
    return { mode, speed: stance.speed, transition: (stance.transitionMs ?? 0) / 1000 };
  }
  return { mode: "base" as const, speed: base, transition: 0 };
}

function movementUptime(speed: number, reach: Reach, clear: boolean, extraReach: number) {
  const scenario = clear ? "clear" : "boss";
  // Interpolate from close to ranged over two metres of additional melee reach.
  // A percentage without an absolute base cannot establish a distance.
  const pressure = movementPressure[scenario];
  const reachShare = reach === "close" ? Math.min(1, Math.max(0, extraReach / 20)) : 0;
  const pace = Math.max(0, speed) / (pressure[reach] - reachShare * (pressure.close - pressure.ranged));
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
    totals.total += hit;
    if (type === "lightning" || type === "fire" || type === "physical" || type === "chaos") totals[type] += hit;
    return totals;
  }, { total: 0, lightning: 0, physical: 0, chaos: 0, fire: 0 });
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

function hitProfile(skill: CandidateSkill, damageSkill: CandidateSkill, spectre: ScoreInput) {
  if (damageSkill.noDirectDamage) return;
  const knownAttack = damageSkill.tags.includes("Attack") && (damageSkill.attackDamagePercent ?? 0) > 0;
  const hit = hitAverages(knownAttack ? { ...damageSkill, attackHit: true } : damageSkill, spectre.damage);
  if (!(hit.total > 0)) return;

  const projectile = damageSkill.tags.includes("Projectile");
  const options = spectre.options;
  const multishot = Boolean(options?.multishot && projectile && spectre.kit?.additionalProjectilesAllowed
    && damageSkill.projectileOverride === undefined);
  const pierce = Boolean(options?.pierce && supportRules.pierce && projectile && !damageSkill.noPierce
    && !damageSkill.projectileBounces && !damageSkill.projectileAlwaysPierces && !damageSkill.fuseMs);
  const splash = Boolean(options?.splash && supportRules.meleeSplash && damageSkill.strike
    && damageSkill.tags.includes("Melee") && !projectile);
  const rapid = Boolean(options?.rapid && skill.tags.includes("Attack"));
  const projectiles = projectile ? projectileCount(damageSkill) + (multishot ? supportRules.projectiles : 0) : 1;
  // A follow-up needs another target along the path or in chain range. Each
  // successive contact assumes a one-in-two chance to find one in the pack.
  const followUps = projectile ? Math.min(clearPackSize - 1, Math.max(
    damageSkill.projectileChains ?? 0,
    pierce || damageSkill.projectileAlwaysPierces ? clearPackSize - 1 : (damageSkill.projectilePierces ?? 0),
  )) : 0;
  const pathTargets = 2 - 0.5 ** followUps;
  // A targeted impact starts with one enemy. At one enemy per four square
  // metres, splash can reach the remaining seven. Separate projectiles can
  // cover some of the same enemies, including when contact events distribute
  // a single volley over time. These are unique pack targets, never boss hits.
  const radius = (damageSkill.areaRadiusDecimetres ?? 0) / 10
    * Math.max(0, 1 + (damageSkill.evidence?.radiusPercent ?? 0) / 100);
  const area = Math.PI * Math.max(radius, splash ? 1.5 : 0) ** 2;
  const neighbours = clearPackSize - 1;
  const footprint = 1 + neighbours * -Math.expm1(-area / (4 * neighbours));
  const perPath = Math.min(clearPackSize, pathTargets * footprint);
  const packTargets = clearPackSize * (1 - (1 - perPath / clearPackSize) ** projectiles);
  // Additional pierce contacts lose 20% per prior enemy. Weight the new
  // coverage only, preserving full damage on the initial target.
  const piercePaths = pierce ? Array.from({ length: followUps + 1 }, (_, i) => {
    const width = Math.min(1, (2 - 0.5 ** i) * footprint / clearPackSize);
    return 1 - (1 - width) ** projectiles;
  }) : undefined;
  const extraReach = damageSkill.tags.includes("Attack") && !projectile
    ? (damageSkill.extraReachDecimetres ?? 0) + Math.max(0, (damageSkill.evidence?.baseReach ?? 0) - 10) : 0;
  const rehit = damageSkill.sameTargetIntervalMs && damageSkill.durationMs
    ? Math.min(projectileCount(damageSkill), Math.max(1, Math.ceil(damageSkill.durationMs / damageSkill.sameTargetIntervalMs))) : 1;
  const combo = spectre.kit?.animationCombo;
  const animations = skill.animationHits ?? (combo?.effectId === skill.id ? combo.hits : []);
  const meanContacts = animations.length ? animations.flat().length / animations.length : 1;
  const damagePerUse = animations.length ? animations.flat().reduce((sum, multiplier) => sum + multiplier, 0) / animations.length : 1;
  const firstContactDamage = damageSkill.bossAdditionalContactsUnverified && animations.length
    ? animations.reduce((sum, [first]) => sum + first, 0) / animations.length : undefined;

  const multiplier = multishot ? supportRules.multishotDamage : 1;
  const reference = damageSkill.spellHit ? spellReference : attackReference;
  const effects = options?.hitsOnly ? undefined : hitEffects(damageSkill, hit,
    multiplier * spectreDamageMultiplier / reference, multiplier * spectreDamageMultiplier, ailmentThresholdAt(viabilityLevel));
  return {
    effects, piercePaths, multishot, rapid,
    supports: [rapid && "Rapid Attacks II", splash && "Melee splash", multishot && "Multishot II", pierce && "Pierce III"].filter(Boolean).join(", "),
    name: damageSkill.name ?? actionLabels[damageSkill.id] ?? ["Unnamed", damageSkill.spellHit?.ranges[0]?.type,
      projectile && "projectile", damageSkill.spellHit ? "spell" : "attack"].filter(Boolean).join(" "),
    normalizedHit: hit.total * multiplier / reference,
    lightning: hit.lightning * multiplier * Math.max(0, 1 + (damageSkill.moreShockDamagePercent ?? 0) / 100),
    shockChanceMultiplier: Math.max(0, 1 + (damageSkill.increasedShockChancePercent ?? 0) / 100)
      * Math.max(0, 1 + (damageSkill.moreShockChancePercent ?? 0) / 100),
    shockMagnitudeBonus: damageSkill.increasedShockMagnitudePercent ?? 0,
    packTargets, bossHits: rehit, meanContacts, damagePerUse, firstContactDamage,
    combo: animations.length > 0,
    reach: attackReach(skill, damageSkill), extraReach,
    footprintNote: followUps ? "Pack coverage discounts each additional chain or pierce contact"
      : projectiles > 1 ? "Overlapping projectiles count each pack target once per volley"
      : radius ? "Splash coverage uses the impact radius and estimated pack density" : undefined,
  };
}

type HitProfile = NonNullable<ReturnType<typeof hitProfile>>;

function attackProfile(skill: CandidateSkill, spectre: ScoreInput, payload?: CandidateSkill) {
  const damage = hitProfile(skill, payload ?? skill, spectre);
  if (!damage) return;
  const actionDealsAttackDamage = skill.tags.includes("Attack") && (skill.attackDamagePercent ?? 0) > 0;
  const attackTime = skill.attackMs ?? (skill.attackHit || actionDealsAttackDamage ? spectre.attackTimeMs : 0);
  const clip = spectre.options?.fullClip && !skill.animationCastMs && skill.castMs
    ? Math.max(skill.evidence?.otherClip ?? 0, skill.castMs) : undefined;
  const baseTime = (clip ?? skill.animationCastMs ?? skill.castMs)
    ?? (attackTime / Math.max(0.1, 1 + (skill.attackSpeedPercent ?? 0) / 100));
  const action = baseTime / ((damage.rapid ? 1 + supportRules.attackSpeed : 1) * (damage.multishot ? supportRules.multishotSpeed : 1));
  if (!(action > 0)) return;

  // The parent can have its own hit. Both hits use a single action interval and reserve animation time once.
  const parentHit = payload ? hitProfile(skill, skill, spectre) : undefined;
  return {
    actionId: skill.id as string | undefined, name: damage.name,
    hits: parentHit ? [damage, parentHit] : [damage],
    actionTime: Math.max(500, action, skill.minimumActionMs ?? 0, payload?.minimumActionMs ?? 0) / 1000,
    cooldown: (skill.cooldownMs ?? 0) / 1000,
    fuse: (skill.fuseMs ?? 0) / 1000,
    endsSummon: Boolean(skill.endsSummon || payload?.endsSummon),
    repeatRateUnverified: Boolean(skill.repeatRateUnverified || payload?.repeatRateUnverified),
    animationTiming: Boolean(skill.animationTiming || skill.animationCastMs || (clip && clip !== skill.castMs)),
    reach: damage.reach,
    packTargets: Math.max(damage.packTargets, parentHit?.packTargets ?? 0),
    combo: damage.combo,
    footprintNote: damage.footprintNote,
  };
}

type AttackProfile = NonNullable<ReturnType<typeof attackProfile>>;

function baseDamageProfile(spectre: ScoreInput): AttackProfile {
  const name = spectre.evidence?.noHit ? "No supported hit" : "Base attack estimate";
  return {
    name, actionId: undefined,
    actionTime: Math.max(500, spectre.attackTimeMs || 1500) / 1000, cooldown: 0,
    fuse: 0,
    endsSummon: false, animationTiming: false, repeatRateUnverified: false,
    packTargets: 1, combo: false, reach: "close", footprintNote: undefined,
    hits: spectre.evidence?.noHit ? [] : [{
      effects: undefined, piercePaths: undefined, multishot: false, rapid: false, supports: "",
      name, extraReach: 0, normalizedHit: spectre.damage / 100,
      lightning: 0, shockChanceMultiplier: 0, shockMagnitudeBonus: 0,
      packTargets: 1, bossHits: 1, meanContacts: 1, damagePerUse: 1, firstContactDamage: undefined,
      combo: false, reach: "close", footprintNote: undefined,
    }],
  };
}

function shockRate(hit: HitProfile, baseHitRate: number) {
  const threshold = ailmentThresholdAt(viabilityLevel);
  if (!(hit.lightning > 0 && baseHitRate > 0 && threshold > 0)) return 0;
  const lightningDamage = hit.lightning * spectreDamageMultiplier;
  return baseHitRate * Math.min(1, shockRules.chanceScale * (lightningDamage / threshold) ** shockRules.chanceExponent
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

function actionDelivery(skill: AttackProfile, copies: number, movement: ReturnType<typeof movementScenario>, clear: boolean, windowSeconds: number,
  jump?: CombatSkill) {
  const interval = Math.max(skill.actionTime, Math.min(skill.cooldown, windowSeconds));
  const arrival = clear ? Math.max(0, 1 - skill.fuse / clearWindowSeconds) : 1;
  // In a stance scenario pay a single switch at the start of the encounter.
  const available = Math.max(0, windowSeconds - movement.transition);
  const landsInWindow = skill.actionTime + skill.fuse <= available;
  const useRate = skill.endsSummon ? Number(clear && landsInWindow) / clearWindowSeconds
    : Number(landsInWindow) * arrival / interval;
  const uptime = (hit: HitProfile) => {
    const walking = movementUptime(movement.speed, hit.reach, clear, hit.extraReach);
    // Optional approach scenario. Charge the entire jump and credit at most
    // the out-of-range time it could replace, once per available cooldown.
    let inRange = walking;
    if (hit.reach === "close" && jump?.jumpMs && jump.cooldownMs && available > 0) {
      const cycle = Math.min(available, jump.cooldownMs / 1000);
      inRange = Math.max(walking, 1 - jump.jumpMs / 1000 / cycle);
    }
    return inRange * (skill.endsSummon ? 1 : Math.max(0, 1 - movement.transition / windowSeconds));
  };
  const attackUptime = skill.hits.length ? uptime(skill.hits[0]) : 0;
  const delivery: DamageDelivery & { contactsPerSecond: number } = { contactsPerSecond: 0, damageRate: 0, shockRate: 0, weightedShockMagnitude: 0 };
  for (const hit of skill.hits) {
    const firstContactDamage = clear ? undefined : hit.firstContactDamage;
    const contacts = firstContactDamage === undefined ? hit.meanContacts : 1;
    const damagePerUse = firstContactDamage ?? hit.damagePerUse;
    const bossHits = firstContactDamage === undefined ? hit.bossHits : 1;
    const cover = clear ? clearPackSize * (1 - (1 - hit.packTargets / clearPackSize) ** copies) : copies * bossHits;
    const baseHitRate = cover * useRate * uptime(hit);
    let damageTargets = cover;
    if (clear && hit.piercePaths) {
      let previous = 0;
      damageTargets = 0;
      for (const [i, width] of hit.piercePaths.entries()) {
        const covered = clearPackSize * (1 - (1 - width) ** copies);
        damageTargets += (covered - previous) * Math.max(0, 1 - supportRules.pierceLoss * i);
        previous = covered;
      }
    }
    const damageWeightedHitRate = damageTargets * useRate * uptime(hit) * damagePerUse;
    const rate = shockRate(hit, damageWeightedHitRate / (clear ? clearPackSize : 1));
    delivery.contactsPerSecond += baseHitRate * contacts;
    const direct = hit.normalizedHit * spectreDamageMultiplier * damageWeightedHitRate;
    delivery.damageRate += direct;
    applyEffects(delivery, hit.effects, baseHitRate * contacts, damageWeightedHitRate, direct);
    delivery.shockRate += rate;
    delivery.weightedShockMagnitude += rate * shockRules.baseMagnitude * Math.max(0, 1 + hit.shockMagnitudeBonus / 100);
  }
  return {
    ...delivery,
    supports: skill.hits.map(h => h.supports).filter(Boolean).join(", "),
    jump: skill.reach === "close" && jump?.jumpMs ? jump.jumpMs : undefined,
    actionId: skill.actionId, skill: skill.name,
    packTargets: skill.packTargets, interval, fuse: skill.fuse, attackUptime,
    endsSummon: skill.endsSummon, animationTiming: skill.animationTiming,
    combo: skill.combo, footprintNote: clear ? skill.footprintNote : undefined,
    bossFirstContactOnly: !clear && skill.hits.some(hit => hit.firstContactDamage !== undefined),
    actionShare: skill.actionTime / interval,
  };
}

export function sharedShockOutput(delivery: DamageDelivery, clear: boolean, windowSeconds = clear ? clearWindowSeconds : bossWindowSeconds) {
  const uptime = shockUptime(delivery.shockRate, clear);
  const magnitude = delivery.shockRate > 0 ? delivery.weightedShockMagnitude / delivery.shockRate : 0;
  const shockBonus = uptime * magnitude;
  const effects = effectOutput(delivery, clear ? clearPackSize : 1, windowSeconds);
  return { ...effects, shockUptime: uptime, shockBonus,
    output: (delivery.damageRate + effects.ignite + effects.poison + effects.blood) * (1 + shockBonus) };
}

function rotationDelivery(main: ReturnType<typeof actionDelivery>, clear: boolean, burst?: ReturnType<typeof actionDelivery>, burstUse = 1, windowSeconds?: number) {
  const burstShare = (burst?.actionShare ?? 0) * burstUse;
  const mainShare = 1 - burstShare;
  const totals: DamageDelivery = { damageRate: 0, shockRate: 0, weightedShockMagnitude: 0 };
  addDelivery(totals, main, mainShare);
  if (burst) addDelivery(totals, burst, burstUse);
  const result = {
    ...main,
    contactsPerSecond: main.contactsPerSecond * mainShare + (burst?.contactsPerSecond ?? 0) * burstUse,
    attackUptime: main.attackUptime * mainShare + (burst?.attackUptime ?? 0) * burstShare,
    ...sharedShockOutput(totals, clear, windowSeconds),
    supports: [...new Set([main.supports, burst?.supports].filter(Boolean))].join(", "),
    bossFirstContactOnly: main.bossFirstContactOnly || (burst?.bossFirstContactOnly ?? false),
    openingActionId: burst?.actionId, openingSkill: burst?.skill,
    footprintNote: burst?.footprintNote ?? main.footprintNote,
  };
  return { result, totals, main, burst, burstShare, burstUse };
}

function spectreCombat(spectre: ScoreInput, copies: number, bossCadence: typeof defaultBossCadence) {
  const active = spectre.kit?.combatSkills.filter(skill => !skill.onDeath) ?? [];
  const spark = active.find(skill => skill.monsterSpark && !skill.projectileNova && !skill.secondaryAction);
  const links = spectre.kit?.linkedEffects ?? {};
  const payloads = new Set(active.map(skill => links[skill.id]).filter(Boolean));
  const profiles = active.flatMap(skill => {
    if (spark && skill.monsterSpark && skill.projectileNova) {
      // Nova's spread is authored, but the client has no rotation weights.
      // Allow one opening volley per modeled pack and give it a full Spark cast slot.
      const nova = attackProfile({
        ...skill, castMs: spark.castMs, animationCastMs: spark.animationCastMs,
        cooldownMs: clearWindowSeconds * 1000, repeatRateUnverified: true,
      }, spectre);
      return nova ? [{ ...nova, footprintNote: "One Spark Nova per pack · selection rate unverified" }] : [];
    }
    if (skill.inferredImpact && !spectre.options?.followUp) return [];
    if (skill.secondaryAction || skill.unverifiedCadence || payloads.has(skill.id)
      || (spectre.kit?.detonationMelee && skill.id === "MeleeAtAnimationSpeed")) return [];
    const link = links[skill.id];
    const profile = attackProfile(skill, spectre, link ? active.find(effect => effect.id === link) : undefined);
    return profile ? [profile] : [];
  });
  const basis = profiles.length ? "Extracted skill model" : spectre.evidence?.noHit ? "No supported hit" : "Base damage estimate";
  const movement = movementScenario(spectre);
  const jump = spectre.options?.engage ? active.find(s => s.jumpMs && s.leapMinDistance && s.cooldownMs && !s.secondaryAction) : undefined;
  const best = (clear: boolean) => {
    const eligible = clear ? profiles : profiles.filter(profile => !profile.repeatRateUnverified);
    const candidates = eligible.length ? eligible : [baseDamageProfile(spectre)];
    const windowSeconds = clear ? clearWindowSeconds : bossCadence.windowSeconds;
    const actions = candidates.map(skill => actionDelivery(skill, copies, movement, clear, windowSeconds, jump));
    const repeatable = actions.filter((action, index) => {
      const { cooldown, actionTime } = candidates[index];
      return cooldown <= actionTime && !action.endsSummon;
    });
    const openers = actions.filter((action, index) => candidates[index].cooldown && !action.endsSummon && action.actionShare < 1);
    const standalone = actions.map(action => rotationDelivery(action, clear, undefined, 1, windowSeconds));
    const burstUse = clear ? 1 : bossCadence.burstUse;
    const rotations = burstUse > 0
      ? repeatable.flatMap(main => openers.map(opener => rotationDelivery(main, clear, opener, burstUse, windowSeconds))) : [];
    // Explicit what-if only. Model one application followed by one ordinary
    // attack, paying for both actions and sharing the debuff across the group.
    if (spectre.options?.followUp && !spectre.options.hitsOnly) {
      for (const apply of repeatable.filter(a => a.effects?.blood)) {
        const consume = repeatable.find(a => a.actionId === "MeleeAtAnimationSpeed" && !a.effects?.blood);
        if (consume && apply.interval + consume.interval <= windowSeconds) {
          rotations.push(rotationDelivery(consume, clear, apply, apply.interval / (apply.interval + consume.interval), windowSeconds));
        }
      }
    }
    return [...standalone, ...rotations].reduce((highest, candidate) => candidate.result.output > highest.result.output ? candidate : highest);
  };
  return { active, basis, clear: best(true), boss: best(false) };
}

export function lineupGroupDelivery(spectre: ScoreInput, copies: number) {
  const { clear, boss } = spectreCombat(spectre, copies, defaultBossCadence);
  const phases = [{ damage: clear.main, share: 1 - clear.burstShare, rateWeight: 1 - clear.burstShare }];
  if (clear.burst) phases.push({ damage: clear.burst, share: clear.burstShare, rateWeight: clear.burstUse });
  return { clear: phases.map(({ damage, share, rateWeight }) => {
    const phase: DamageDelivery = { damageRate: 0, shockRate: 0, weightedShockMagnitude: 0 };
    addDelivery(phase, damage, rateWeight);
    return { footprint: damage.packTargets / clearPackSize, share, ...phase };
  }), boss: boss.totals };
}

export function scoreSpectre(spectre: ScoreInput, budget = defaultSpiritBudget, {
  reservationEfficiency = 0, bossCadence = defaultBossCadence,
}: { reservationEfficiency?: number; bossCadence?: typeof defaultBossCadence } = {}) {
  const spiritCost = spectreSpiritCost(spectre.spirit, reservationEfficiency);
  const copies = Math.floor(budget / spiritCost);
  const combat = spectreCombat(spectre, copies, bossCadence);
  const { active, basis } = combat;
  const clear = combat.clear.result;
  const boss = combat.boss.result;

  const activeLineup = copies > 0;
  const movement = movementScenario(spectre);
  const moving = active.some(skill => skill.tags.includes("Movement"));
  const leech = Boolean(spectre.kit?.physicalAttackLifeLeechPercent);
  const exposure = active.some(skill => skill.oilExposurePercent);
  const corruptedBlood = active.some(skill => skill.corruptedBloodStacks || skill.corruptedBloodDamagePercent);
  // Per-copy Spirit is already accounted for in lineup damage. Only count its effect once.
  const shared = [
    category("Mobility", 15, activeLineup ? (movement.speed + (moving ? 6 : 0)) / 60 : 0,
      `${movement.speed === spectre.movementSpeed ? "Base" : "Stance"} movement ${movement.speed}${moving ? " · movement skill" : ""}`),
    category("Survivability", 10, activeLineup ? spectre.life / 350 + (leech ? 0.1 : 0) : 0,
      `${spectre.life}% base life${leech ? " · life leech" : ""}`),
    category("Utility", 5, activeLineup ? (exposure ? 0.7 : 0) + (corruptedBlood ? 0.35 : 0) : 0,
      [exposure && "Elemental Exposure", corruptedBlood && "Corrupted Blood"].filter(Boolean).join(" · ") || "Other debuffs not modeled"),
  ];
  const clearStrength = clear.output / (10 + clear.output);
  const bossStrength = boss.output / (8 + boss.output);
  const clearDelivery = category("Clear delivery", 70, clearStrength,
    `${actionNames(clear)} · ${clear.contactsPerSecond.toFixed(2)} pack contacts/s`);
  const bossDelivery = category("Boss delivery", 70, bossStrength,
    `${actionNames(boss)} · ${boss.contactsPerSecond.toFixed(2)} hits/s`);
  const sharedPoints = shared.reduce((sum, item) => sum + item.points, 0);
  const clearScore = sharedPoints + clearDelivery.points;
  const bossScore = sharedPoints + bossDelivery.points;
  // Keep half-points in the breakdown until the two displayed scores are averaged.
  const weighted = [clearDelivery, bossDelivery].map(item => ({
    ...item, max: item.max / 2, points: item.points / 2,
  }));
  return {
    score: Math.round((clearScore + bossScore) / 2),
    categories: [...weighted, ...shared], basis, copies, budget, spiritCost, reservationEfficiency,
    combat: {
      clear: { ...clear, score: clearScore },
      boss: { ...boss, score: bossScore },
    },
  };
}

function actionNames(scene: ReturnType<typeof rotationDelivery>["result"]) {
  return scene.openingSkill ? `${scene.skill} + ${scene.openingSkill}` : scene.skill;
}

export type SpectreViability = ReturnType<typeof scoreSpectre>;
