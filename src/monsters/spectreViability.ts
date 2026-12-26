import { alternateTimeShare, assumedActionRange, clearProfile, clearScenarios, clearTargetSeconds, clearWindowSeconds,
  effectWindow, engagementUptime, projectileCount, screenUptime, volleyCoverage } from "./spectreClear";
import type { Spectre } from "./spectreCatalog";
import { ailmentThresholdAt, autoSupportRules, persistentDamage, supportRules, shockRules, skillHitRanges, type CombatSkill } from "./spectreSkills";
import { type SupportSet, executeFactor, legionStats, supportedPersistent, summonMultiplier, frenzyEffect, rageRamp, supportedHit, supportedSpeed } from "./spectreSupports";
import { spectreSpiritCost } from "./spectreSpirit";
import { addDelivery, applyEffects, effectOutput, hitEffects, type DamageDelivery } from "./spectreEffects";
export type { DamageDelivery } from "./spectreEffects";
export { clearWindowSeconds } from "./spectreClear";

export const viabilityLevel = 65;
export const defaultSpiritBudget = 450;
export const defaultMovementMode = "run" as const;
export const bossWindowSeconds = 8;
const defaultBossCadence = { windowSeconds: bossWindowSeconds, burstUse: 1 };
// The inherent Spectre bonus from the 0.3.0 patch notes applies to modeled
// hits. Keep it out of the extracted base hits and the normalization references.
export const spectreDamageMultiplier = 1.25;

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

export function hitAverages(skill: CombatSkill, damagePercent: number) {
  return skillHitRanges(skill, damagePercent, viabilityLevel).reduce((totals, { type, min, max }) => {
    const hit = (min + max) / 2;
    totals.total += hit;
    totals.totalMax += max;
    if (type === "physical") totals.physicalMax += max;
    if (type === "lightning" || type === "fire" || type === "physical" || type === "chaos") totals[type] += hit;
    return totals;
  }, { total: 0, lightning: 0, physical: 0, chaos: 0, fire: 0, physicalMax: 0, totalMax: 0 });
}

const baseAttack: CombatSkill = { tags: ["Attack"], attackHit: true };
const attackReference = hitAverages(baseAttack, 100).total;
// Spell and attack sources have different extracted hit scales. Normalize within each family.
const spellReference = hitAverages({ tags: [], spellHit: {
  baseEffectiveness: 1, incrementalEffectiveness: 0.1, damageIncrementalEffectiveness: 0.0175,
  ranges: [{ type: "lightning", min: 0.5, max: 1.5, scalesWithLevel: true }],
} }, 100).total;

function hitProfile(skill: CandidateSkill, damageSkill: CandidateSkill, spectre: ScoreInput) {
  if (damageSkill.noDirectDamage) return;
  const knownAttack = damageSkill.tags.includes("Attack") && (damageSkill.attackDamagePercent ?? 0) > 0;
  const base = hitAverages(knownAttack ? { ...damageSkill, attackHit: true } : damageSkill, spectre.damage);
  const ongoing = spectre.options?.hitsOnly ? [] : persistentDamage(damageSkill, viabilityLevel);
  if (!(base.total > 0 || ongoing.length)) return;

  const projectile = damageSkill.tags.includes("Projectile");
  const profile = clearProfile(damageSkill, spectre.options, spectre.kit?.additionalProjectilesAllowed);
  const { multishot } = profile;
  const rapid = Boolean(spectre.options?.rapid && skill.tags.includes("Attack"));
  const extraReach = damageSkill.tags.includes("Attack") && !projectile
    ? (damageSkill.extraReachDecimetres ?? 0) + Math.max(0, (damageSkill.evidence?.baseReach ?? 0) - 10) : 0;
  const rehit = damageSkill.sameTargetIntervalMs && damageSkill.durationMs
    ? Math.min(projectileCount(damageSkill), Math.max(1, Math.ceil(damageSkill.durationMs / damageSkill.sameTargetIntervalMs))) : 1;
  // Extra projectiles alone don't establish overlapping explosions. Cap the
  // optional boss sensitivity check at actual shots after support penalties.
  const blasts = damageSkill.grenadeBlast && multishot
    ? Math.min(projectileCount(damageSkill) + supportRules.projectiles,
      Math.max(1, spectre.options?.conditions?.grenadeHits ?? 1)) : 1;
  const combo = spectre.kit?.animationCombo;
  const animations = skill.animationHits ?? (combo?.effectId === skill.id ? combo.hits : []);
  const meanContacts = animations.length ? animations.flat().length / animations.length : 1;
  const damagePerUse = animations.length ? animations.flat().reduce((sum, multiplier) => sum + multiplier, 0) / animations.length : 1;
  const firstContactDamage = damageSkill.bossAdditionalContactsUnverified && animations.length
    ? animations.reduce((sum, [first]) => sum + first, 0) / animations.length : undefined;

  const multiplier = multishot ? supportRules.multishotDamage : 1;
  const reference = damageSkill.spellHit ? spellReference : attackReference;
  const melee = damageSkill.tags.includes("Melee") && damageSkill.tags.includes("Attack");
  const conditions = spectre.options?.conditions;
  const legion = conditions?.legionActive && !spectre.options?.hitsOnly
    ? legionStats(spectre.life, viabilityLevel).ignite / attackReference : 0;
  const scaledHit = (gems?: SupportSet) => {
    const hitMultiplier = multiplier * executeFactor(gems, conditions);
    const hit = gems ? supportedHit(base, melee, gems, spectre.options?.types ?? 1) : base;
    return {
      effects: spectre.options?.hitsOnly ? undefined : hitEffects(damageSkill, hit,
        hitMultiplier * spectreDamageMultiplier / reference, hitMultiplier * spectreDamageMultiplier, ailmentThresholdAt(viabilityLevel)),
      persistent: ongoing.length ? {
        rate: ongoing.reduce((sum, part) => sum + supportedPersistent(part.type, part.perSecond, gems, spectre.options?.types ?? 1), 0)
          * multiplier * spectreDamageMultiplier / spellReference,
        seconds: damageSkill.persistent!.durationMs / 1000,
      } : undefined,
      extract: gems?.impale && conditions?.extractionRate && !spectre.options?.hitsOnly
        && damageSkill.tags.includes("Attack") && hit.physical > 0
        ? { fraction: hit.physical / hit.total * autoSupportRules.impale.stored, rate: conditions.extractionRate } : undefined,
      legion: gems?.legion && !gems.pure ? legion : 0,
      normalizedHit: hit.total * hitMultiplier / reference,
      lightning: (hit.lightning + (gems?.esh ? hit.chaos : 0)) * hitMultiplier * Math.max(0, 1 + (damageSkill.moreShockDamagePercent ?? 0) / 100),
    };
  };
  return {
    ...profile, ...scaledHit(spectre.options?.gems), scaledHit, rapid,
    supports: [rapid && "Rapid Attacks II", profile.supports].filter(Boolean).join(", "),
    bossSupports: [rapid && "Rapid Attacks II", multishot && "Multishot II"].filter(Boolean).join(", "),
    name: damageSkill.name ?? actionLabels[damageSkill.id] ?? ["Unnamed", damageSkill.spellHit?.ranges[0]?.type,
      projectile && "projectile", damageSkill.spellHit ? "spell" : "attack"].filter(Boolean).join(" "),
    shockChanceMultiplier: Math.max(0, 1 + (damageSkill.increasedShockChancePercent ?? 0) / 100)
      * Math.max(0, 1 + (damageSkill.moreShockChancePercent ?? 0) / 100),
    shockMagnitudeBonus: damageSkill.increasedShockMagnitudePercent ?? 0,
    directHit: base.total > 0,
    bossHits: Math.max(rehit, blasts), meanContacts, damagePerUse, firstContactDamage,
    combo: animations.length > 0,
    reach: attackReach(skill, damageSkill), extraReach,
  };
}

type HitProfile = NonNullable<ReturnType<typeof hitProfile>>;

function attackProfile(skill: CandidateSkill, spectre: ScoreInput, payload?: CandidateSkill) {
  const damage = hitProfile(skill, payload ?? skill, spectre);
  if (!damage) return;
  const actionDealsAttackDamage = skill.tags.includes("Attack") && (skill.attackDamagePercent ?? 0) > 0;
  const attackTime = skill.attackMs ?? (skill.attackHit || actionDealsAttackDamage ? spectre.attackTimeMs : 0);
  const clip = !skill.animationCastMs && skill.castMs && (skill.evidence?.otherClip ?? 0) > skill.castMs
    ? skill.evidence?.otherClip : undefined;
  const baseTime = (skill.animationCastMs ?? skill.castMs)
    ?? (attackTime / Math.max(0.1, 1 + (skill.attackSpeedPercent ?? 0) / 100));
  if (!(baseTime > 0)) return;
  const speed = supportedSpeed(skill, spectre.options) * (damage.multishot ? supportRules.multishotSpeed : 1);
  const seconds = (ms: number) => Math.max(500, ms / speed, skill.minimumActionMs ?? 0, payload?.minimumActionMs ?? 0) / 1000;
  const useClip = clip && spectre.options?.fullClip;

  // The parent can have its own hit. Both hits use a single action interval and reserve animation time once.
  const parentHit = payload ? hitProfile(skill, skill, spectre) : undefined;
  return {
    actionId: skill.id as string | undefined, name: damage.name,
    hits: parentHit ? [damage, parentHit] : [damage],
    actionTime: seconds(useClip ? clip : baseTime),
    rage: Boolean(spectre.options?.gems?.rage && skill.tags.includes("Melee") && skill.tags.includes("Attack")),
    minimum: Math.max(500, skill.minimumActionMs ?? 0, payload?.minimumActionMs ?? 0) / 1000,
    longerTime: clip ? seconds(clip) : undefined,
    rangePercent: skill.evidence?.rangePercent,
    cooldown: (skill.cooldownMs ?? 0) / 1000,
    fuse: (skill.fuseMs ?? 0) / 1000,
    releaseFraction: skill.release && skill.release.contactMs / skill.release.clipMs,
    endsSummon: Boolean(skill.endsSummon || payload?.endsSummon),
    repeatRateUnverified: Boolean(skill.repeatRateUnverified || payload?.repeatRateUnverified),
    animationTiming: Boolean(skill.animationTiming || skill.animationCastMs || useClip),
    reach: damage.reach,
    combo: damage.combo,
    footprintNote: damage.footprintNote,
  };
}

type AttackProfile = NonNullable<ReturnType<typeof attackProfile>>;

function baseDamageProfile(spectre: ScoreInput): AttackProfile {
  const name = spectre.evidence?.noHit ? "No supported hit" : "Base attack estimate";
  // Without a confirmed attack, use only summon-wide damage modifiers.
  const scaledHit = (gems?: SupportSet) => ({
    normalizedHit: spectre.damage / 100 * summonMultiplier(gems, spectre.options?.types ?? 1),
    lightning: 0, effects: undefined, persistent: undefined, extract: undefined, legion: 0,
  });
  return {
    name, rage: false, minimum: 0.5, actionId: undefined, longerTime: undefined, rangePercent: undefined,
    actionTime: Math.max(500, spectre.attackTimeMs || 1500) / 1000, cooldown: 0,
    fuse: 0, releaseFraction: undefined,
    endsSummon: false, animationTiming: false, repeatRateUnverified: false,
    combo: false, reach: "close", footprintNote: undefined,
    hits: spectre.evidence?.noHit ? [] : [{
      ...clearProfile(baseAttack), scaledHit, ...scaledHit(spectre.options?.gems), rapid: false, bossSupports: "",
      name, extraReach: 0, shockChanceMultiplier: 0, shockMagnitudeBonus: 0,
      directHit: true, bossHits: 1, meanContacts: 1, damagePerUse: 1, firstContactDamage: undefined,
      combo: false, reach: "close",
    }],
  };
}

function shockRate(hit: HitProfile, baseHitRate: number, lightning = hit.lightning) {
  const threshold = ailmentThresholdAt(viabilityLevel);
  if (!(lightning > 0 && baseHitRate > 0 && threshold > 0)) return 0;
  const lightningDamage = lightning * spectreDamageMultiplier;
  return baseHitRate * Math.min(1, shockRules.chanceScale * (lightningDamage / threshold) ** shockRules.chanceExponent
    * hit.shockChanceMultiplier);
}

function shockUptime(rate: number, packWindow: boolean, seconds: number) {
  // Independent hit opportunities share one Shock. A Poisson approximation handles fractional hit rates.
  const duration = shockRules.durationSeconds;
  if (!packWindow) return -Math.expm1(-rate * duration);
  if (!rate) return 0;
  const start = Math.min(seconds, duration);
  const ramp = start + Math.expm1(-rate * start) / rate;
  const sustained = (seconds - start) * -Math.expm1(-rate * duration);
  return Math.max(0, (ramp + sustained) / seconds);
}

function actionDelivery(skill: AttackProfile, copies: number, movement: ReturnType<typeof movementScenario>, packIndex: number, windowSeconds: number,
  jump?: CombatSkill, continuous = false, rescore?: ((gems: SupportSet) => void)[]) {
  const scenario = clearScenarios[packIndex];
  const clear = Boolean(scenario);
  const targets = scenario?.targets ?? 1;
  const engagement = clear ? engagementUptime(scenario, skill.rangePercent) : 1;
  // A 10 s cooldown can open only half the 5 s encounters in sustained
  // mapping. Its longer interval also frees time for regular attacks.
  const cooldown = continuous ? skill.cooldown : Math.min(skill.cooldown, windowSeconds);
  const spacing = Math.max(skill.actionTime, cooldown);
  const rage = skill.rage ? rageRamp(Math.max(0, windowSeconds - movement.transition)
    * movementUptime(movement.speed, skill.reach, clear, skill.hits[0].extraReach) * engagement / spacing, spacing) : undefined;
  const actionTime = rage ? Math.max(skill.minimum, skill.actionTime / rage.speed) : skill.actionTime;
  const interval = Math.max(actionTime, cooldown);
  const arrival = clear ? Math.max(0, 1 - skill.fuse / clearWindowSeconds) : 1;
  // In a stance scenario pay a single switch at the start of the encounter.
  const available = Math.max(0, windowSeconds - movement.transition);
  // For measured launches, only explosions arriving before the boss window
  // closes count. Keep an average rate for the sustained and mapping views.
  const blastTime = actionTime * (skill.releaseFraction ?? 1) + skill.fuse;
  const timedBlast = !clear && skill.releaseFraction && Number.isFinite(available);
  const landsInWindow = blastTime <= available;
  const useRate = skill.endsSummon ? Number(clear && landsInWindow) / clearWindowSeconds
    : timedBlast && landsInWindow ? (1 + Math.floor((available - blastTime) / interval)) / available
    : Number(landsInWindow) * arrival / interval;
  const approach = (reach: Reach, extraReach: number) => {
    const walking = movementUptime(movement.speed, reach, clear, extraReach);
    // Optional approach scenario. Charge the entire jump and credit at most
    // the out-of-range time it could replace, once per available cooldown.
    if (reach === "close" && jump?.jumpMs && jump.cooldownMs && available > 0) {
      const cycle = Math.min(available, jump.cooldownMs / 1000);
      return Math.max(walking, 1 - jump.jumpMs / 1000 / cycle);
    }
    return walking;
  };
  const activeShare = Math.max(0, 1 - movement.transition / windowSeconds);
  const uptime = (hit: HitProfile) => {
    let inRange = approach(hit.reach, hit.extraReach);
    if (clear && !skill.endsSummon) inRange = screenUptime(inRange, scenario, interval, hit.lifetime);
    return inRange * engagement * (skill.endsSummon ? 1 : activeShare);
  };
  // Legion follows the summon, never the projectile. Estimate time near an
  // enemy with the close movement curve (or a gap closer), then the fraction
  // of possible attack distances inside the aura. Uniform depth is a proxy
  // for unknown AI positioning. No lingering shots or cast-rate multiplier.
  const legionTargets = () => {
    const radius = autoSupportRules.legion.radius;
    const ranged = skill.reach === "ranged";
    const depth = ranged
      ? Math.min(scenario?.metres ?? Infinity, assumedActionRange * (1 + (skill.rangePercent ?? 0) / 100))
      : 1 + skill.hits[0].extraReach / 10;
    const nearby = radius / Math.max(radius, depth);
    const pace = ranged ? movementUptime(movement.speed, "close", clear, 0) : approach(skill.reach, 0);
    const contact = clear ? screenUptime(pace, scenario, clearTargetSeconds) : pace;
    return Math.min(targets, copies) * activeShare * contact * nearby;
  };
  let nearbyTargets: number | undefined;
  const attackUptime = skill.hits.length ? uptime(skill.hits[0]) : 0;
  const updates: ((gems: SupportSet) => void)[] = [];
  let packTargets = clear ? 0 : 1, footprint = 0, recovered = 0, impactDelay = 0;
  const delivery: DamageDelivery & { contactsPerSecond: number } = { contactsPerSecond: 0, damageRate: 0, shockRate: 0, weightedShockMagnitude: 0 };
  for (const hit of skill.hits) {
    const firstContactDamage = clear ? undefined : hit.firstContactDamage;
    const contacts = firstContactDamage === undefined ? hit.meanContacts : 1;
    const damagePerUse = firstContactDamage ?? hit.damagePerUse;
    const bossHits = firstContactDamage === undefined ? hit.bossHits : 1;
    const pack = hit.packs[packIndex];
    let cover = copies * bossHits, damageTargets = cover, active = uptime(hit);
    if (clear) {
      const volley = volleyCoverage(pack, targets, copies);
      cover = volley.contacts;
      damageTargets = volley.weighted;
      packTargets = Math.max(packTargets, pack.targetsPerCast * pack.reachable);
      footprint = Math.max(footprint, volley.footprint);
      // Travel already reduces the number of shots arriving before the
      // encounter ends. Delayed ground hits can also lose their target.
      active *= Math.max(0, 1 - pack.travel / windowSeconds);
      const delay = Math.max(skill.fuse, pack.delay);
      if (continuous && delay > 0) {
        impactDelay = Math.max(impactDelay, delay);
        active *= delay > available ? 0 : Math.exp(-delay / clearTargetSeconds);
      }
      recovered += volley.recovered * useRate * active;
    }
    const baseHitRate = cover * useRate * active;
    const damageWeightedHitRate = damageTargets * useRate * active * damagePerUse;
    if (hit.directHit) delivery.contactsPerSecond += baseHitRate * contacts;
    const accumulate = (target: DamageDelivery, scaled: Pick<HitProfile, "lightning" | "normalizedHit" | "effects" | "persistent" | "extract" | "legion">) => {
      const rate = shockRate(hit, damageWeightedHitRate / targets, scaled.lightning);
      const direct = scaled.normalizedHit * spectreDamageMultiplier * damageWeightedHitRate * (rage?.damage ?? 1);
      target.damageRate += direct;
      if (scaled.persistent?.rate && baseHitRate > 0) {
        const p = target.persistent ??= { applications: 0, power: 0, seconds: 0 };
        p.applications += baseHitRate;
        p.power += scaled.persistent.rate * baseHitRate;
        p.seconds += scaled.persistent.seconds * baseHitRate;
      }
      if (!clear && scaled.extract && direct > 0) {
        const x = target.extraction ??= { applications: 0, stored: 0, rate: scaled.extract.rate };
        x.applications += baseHitRate * contacts * autoSupportRules.impale.count;
        x.stored += direct * scaled.extract.fraction;
      }
      // This optional scenario assumes Flammability already reached threshold
      // and at most one nearby enemy per minion. Never add two Ignites together.
      if (scaled.legion) target.legion = scaled.legion * (nearbyTargets ??= legionTargets());
      applyEffects(target, scaled.effects, baseHitRate * contacts, damageWeightedHitRate, direct);
      target.shockRate += rate;
      target.weightedShockMagnitude += rate * shockRules.baseMagnitude * Math.max(0, 1 + hit.shockMagnitudeBonus / 100);
    };
    accumulate(delivery, hit);
    if (rescore) updates.push(gems => accumulate(result, hit.scaledHit(gems)));
  }
  const result = {
    ...delivery,
    supports: skill.hits.map(h => clear ? h.supports : h.bossSupports).filter(Boolean).join(", "),
    jump: skill.reach === "close" && jump?.jumpMs ? jump.jumpMs : undefined,
    actionId: skill.actionId, skill: skill.name,
    packTargets, footprint, recovered, impactDelay,
    carriedCooldown: continuous && skill.cooldown > windowSeconds,
    interval, fuse: skill.fuse, attackUptime, engagement,
    aimedVolley: clear && skill.hits.some(h => h.aimedVolley),
    flight: clear && skill.hits.some(h => h.flight),
    lingering: clear && skill.hits.some(h => h.lifetime && h.lifetime > interval),
    endsSummon: skill.endsSummon, animationTiming: skill.animationTiming,
    combo: skill.combo, footprintNote: clear ? skill.footprintNote : undefined,
    bossFirstContactOnly: !clear && skill.hits.some(hit => hit.firstContactDamage !== undefined),
    actionShare: actionTime / interval,
  };
  if (rescore) rescore.push(gems => {
    result.damageRate = result.shockRate = result.weightedShockMagnitude = 0;
    result.effects = result.persistent = result.extraction = result.legion = undefined;
    for (const update of updates) update(gems);
  });
  return result;
}

export function sharedShockOutput(delivery: DamageDelivery, targets: number, windowSeconds = targets > 1 ? clearWindowSeconds : bossWindowSeconds) {
  const clear = targets > 1;
  const uptime = shockUptime(delivery.shockRate, clear, windowSeconds);
  const magnitude = delivery.shockRate > 0 ? delivery.weightedShockMagnitude / delivery.shockRate : 0;
  const shockBonus = uptime * magnitude;
  const effects = effectOutput(delivery, targets, windowSeconds);
  return { ...effects, shockUptime: uptime, shockBonus,
    output: (delivery.damageRate + effects.ignite + effects.poison + effects.blood + effects.persistent + effects.impale) * (1 + shockBonus) };
}

type Action = ReturnType<typeof actionDelivery>;

function rotationDelivery(main: Action, targets: number, burst?: Action, burstUse = 1, windowSeconds?: number,
  alternatives: Action[] = []) {
  const burstShare = (burst?.actionShare ?? 0) * burstUse;
  // A cooldown skill's rate already accounts for its cooldown. Reserve its
  // animation time once, then share only the remaining time among regular attacks.
  const otherShare = alternatives.length ? (1 - burstShare) * alternateTimeShare : 0;
  const mainShare = 1 - burstShare - otherShare;
  const phases = [{ damage: main, share: mainShare, rateWeight: mainShare }];
  if (burst) phases.push({ damage: burst, share: burstShare, rateWeight: burstUse });
  for (const damage of alternatives) {
    const share = otherShare / alternatives.length;
    phases.push({ damage, share, rateWeight: share });
  }
  const totals: DamageDelivery = { damageRate: 0, shockRate: 0, weightedShockMagnitude: 0 };
  let contactsPerSecond = 0, attackUptime = 0, recovered = 0;
  for (const { damage, share, rateWeight } of phases) {
    addDelivery(totals, damage, rateWeight, share);
    contactsPerSecond += damage.contactsPerSecond * rateWeight;
    attackUptime += damage.attackUptime * share;
    recovered += damage.recovered * rateWeight;
  }
  const result = {
    ...main,
    ...totals,
    contactsPerSecond, attackUptime, recovered,
    impactDelay: phases.reduce((max, p) => Math.max(max, p.damage.impactDelay), 0),
    carriedCooldown: phases.some(p => p.damage.carriedCooldown),
    openingInterval: burst?.interval,
    alternatives: alternatives.map(({ actionId, skill }) => ({ actionId, skill })),
    ...sharedShockOutput(totals, targets, windowSeconds),
    flight: phases.some(p => p.damage.flight),
    lingering: phases.some(p => p.damage.lingering),
    aimedVolley: phases.some(p => p.damage.aimedVolley),
    limitedRange: phases.some(p => p.damage.engagement < 1),
    animationTiming: phases.some(p => p.damage.animationTiming),
    supports: [...new Set(phases.flatMap(p => p.damage.supports.split(", ")).filter(Boolean))].join(", "),
    bossFirstContactOnly: main.bossFirstContactOnly || (burst?.bossFirstContactOnly ?? false),
    openingActionId: burst?.actionId, openingSkill: burst?.skill,
    footprintNote: burst?.footprintNote ?? main.footprintNote,
  };
  return { result, totals, main, burst, phases, burstUse };
}

function prepareCombat(spectre: ScoreInput, copies: number, bossCadence: typeof defaultBossCadence,
  rescore?: ((gems: SupportSet) => void)[]) {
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
  // Turning off persistent damage must not fabricate a basic hit for a
  // caster with only confirmed damage-over-time skills.
  const noHit = spectre.evidence?.noHit || active.some(s => s.persistent && !s.secondaryAction);
  const basis = profiles.length ? "Extracted skill model" : noHit ? "No supported hit" : "Base damage estimate";
  const movement = movementScenario(spectre);
  const jump = spectre.options?.engage ? active.find(s => s.jumpMs && s.leapMinDistance && s.cooldownMs && !s.secondaryAction) : undefined;
  const practical = !spectre.options?.idealClear;
  // Only change the Clear candidates. Bossing keeps its own timing options.
  const clearProfiles = profiles.map(profile => {
    if (!practical) return { ...profile, rangePercent: undefined };
    return profile.longerTime ? { ...profile, actionTime: profile.longerTime, animationTiming: true } : profile;
  });
  const best = (packIndex: number) => {
    const targets = clearScenarios[packIndex]?.targets ?? 1;
    const clear = targets > 1;
    const eligible = clear ? clearProfiles : profiles.filter(profile => !profile.repeatRateUnverified);
    const candidates = eligible.length ? eligible : [baseDamageProfile(noHit ? { ...spectre, evidence: { ...spectre.evidence, noHit: true } } : spectre)];
    const windowSeconds = clear ? clearWindowSeconds : bossCadence.windowSeconds;
    const seconds = clear ? effectWindow(!practical) : windowSeconds;
    const actions = candidates.map(skill => actionDelivery(skill, copies, movement, packIndex, windowSeconds, jump, clear && practical, rescore));
    const repeatable = actions.filter((action, index) => {
      const { cooldown, actionTime } = candidates[index];
      return cooldown <= actionTime && !action.endsSummon;
    });
    const openers = actions.filter((action, index) => candidates[index].cooldown && !action.endsSummon && action.actionShare < 1);
    const burstUse = clear ? 1 : bossCadence.burstUse;
    // Selection must be repeated even when only a damage gem changes.
    // Retain the original action order for exact ties.
    const rotations: { main: Action; burst?: Action; use: number }[] = actions.map(main => ({ main, use: 1 }));
    if (burstUse > 0) {
      for (const main of repeatable) for (const burst of openers) rotations.push({ main, burst, use: burstUse });
    }
    if (spectre.options?.followUp && !spectre.options.hitsOnly) {
      for (const apply of repeatable.filter(a => a.effects?.blood)) {
        const main = repeatable.find(a => a.actionId === "MeleeAtAnimationSpeed" && !a.effects?.blood);
        if (main && apply.interval + main.interval <= windowSeconds) {
          rotations.push({ main, burst: apply, use: apply.interval / (apply.interval + main.interval) });
        }
      }
    }
    const output = ({ main, burst, use }: typeof rotations[number], others?: Action[]) => {
      if (!burst && !others) return sharedShockOutput(main, targets, seconds).output;
      const totals: DamageDelivery = { damageRate: 0, shockRate: 0, weightedShockMagnitude: 0 };
      const mainShare = 1 - (burst?.actionShare ?? 0) * use;
      const otherShare = others ? mainShare * alternateTimeShare : 0;
      const regular = mainShare - otherShare;
      addDelivery(totals, main, regular, regular);
      if (burst) addDelivery(totals, burst, use, 1 - mainShare);
      if (others) for (const action of others) {
        const share = otherShare / others.length;
        addDelivery(totals, action, share, share);
      }
      return sharedShockOutput(totals, targets, seconds).output;
    };
    const choose = () => {
      let pick = rotations[0], strength = output(pick);
      for (let i = 1; i < rotations.length; i++) {
        const next = output(rotations[i]);
        if (next > strength) { pick = rotations[i]; strength = next; }
      }
      // Do not dilute cooldown-only, single-use or explicit alternating rotations.
      if (clear && pick.use === 1 && repeatable.length > 1 && repeatable.includes(pick.main)) {
        const alternatives = repeatable.filter(a => a !== pick.main && (a.damageRate > 0 || a.persistent?.power));
        if (alternatives.length) {
          const mixed = output(pick, alternatives);
          if (practical || mixed > strength) return { pick, strength: mixed, alternatives };
        }
      }
      return { pick, strength, alternatives: undefined };
    };
    return {
      output: () => choose().strength,
      describe: () => {
        const { pick, alternatives } = choose();
        return rotationDelivery(pick.main, targets, pick.burst, pick.use, seconds, alternatives);
      },
    };
  };
  return { active, basis, packs: clearScenarios.map((_, i) => best(i)), boss: best(-1) };
}

function spectreCombat(spectre: ScoreInput, copies: number, bossCadence: typeof defaultBossCadence) {
  const { active, basis, packs, boss } = prepareCombat(spectre, copies, bossCadence);
  return { active, basis, packs: packs.map(p => p.describe()), boss: boss.describe() };
}

// Compile timing, movement and contact geometry once for each mechanical
// setup. Reuse it for the damage-only permutations, then rebuild the winning
// detailed score through the same rotation chooser and effect calculations.
export function prepareSupportTrial(entry: ScoreInput, copies: number) {
  const rescore: ((gems: SupportSet) => void)[] = [];
  const { packs, boss } = prepareCombat(entry, copies, defaultBossCadence, rescore);
  return (gems: SupportSet) => {
    for (const update of rescore) update(gems);
    let clear = 0;
    for (let i = 0; i < packs.length; i++) clear += clearScenarios[i].weight * packs[i].output();
    return { clear, boss: boss.output() };
  };
}

export function lineupGroupDelivery(spectre: ScoreInput, copies: number) {
  const { packs, boss } = spectreCombat(spectre, copies, defaultBossCadence);
  return { packs: packs.map(({ phases }, index) =>
    phases.map(({ damage, share, rateWeight }) => {
      const phase: DamageDelivery = { damageRate: 0, shockRate: 0, weightedShockMagnitude: 0 };
      addDelivery(phase, damage, rateWeight, share);
      return { footprint: damage.footprint / clearScenarios[index].targets, share, ...phase };
    })), boss: boss.totals };
}

type PackOutput = ReturnType<typeof sharedShockOutput>;

// Combine the actual modeled output, including pack-specific Shock and ailments,
// before the rating curve. The lineup search uses precisely this same quantity.
export function blendClear(packs: readonly PackOutput[]) {
  let output = 0, beforeShock = 0, shockUptime = 0, ignite = 0, poison = 0, blood = 0, persistent = 0;
  for (let i = 0; i < clearScenarios.length; i++) {
    const { weight } = clearScenarios[i];
    const p = packs[i];
    const multiplier = 1 + p.shockBonus;
    output += weight * p.output;
    beforeShock += weight * p.output / multiplier;
    shockUptime += weight * p.shockUptime;
    ignite += weight * p.ignite * multiplier;
    poison += weight * p.poison * multiplier;
    blood += weight * p.blood * multiplier;
    persistent += weight * p.persistent * multiplier;
  }
  // Preserve each effect's share of the post-Shock total in the breakdown.
  const multiplier = beforeShock ? output / beforeShock : 1;
  return { output, shockBonus: multiplier - 1, shockUptime,
    ignite: ignite / multiplier, poison: poison / multiplier, blood: blood / multiplier, persistent: persistent / multiplier };
}

export const clearStrength = (output: number) => output / (10 + output);
export const bossStrengthFor = (output: number) => output / (8 + output);
export function survivalFactor(entry: ScoreInput, taken: number) {
  return (entry.life / 350 + (entry.kit?.physicalAttackLifeLeechPercent ? 0.1 : 0)) / (1 + taken / 100);
}

export function scoreSpectre(spectre: ScoreInput, budget = defaultSpiritBudget, {
  reservationEfficiency = 0, bossCadence = defaultBossCadence,
}: { reservationEfficiency?: number; bossCadence?: typeof defaultBossCadence } = {}) {
  const spiritCost = spectreSpiritCost(spectre.spirit, reservationEfficiency);
  const copies = Math.floor(budget / spiritCost);
  const combat = spectreCombat(spectre, copies, bossCadence);
  const { active, basis } = combat;
  const packs = combat.packs.map(p => p.result);
  const mean = (key: "contactsPerSecond" | "attackUptime" | "packTargets" | "damageRate" | "shockRate" | "weightedShockMagnitude" | "recovered") =>
    clearScenarios.reduce((sum, scenario, i) => sum + scenario.weight * packs[i][key], 0);
  const clear = {
    // Retain the largest encounter's representative action for single-action
    // consumers. Report each encounter's own rotation in the detailed view.
    ...packs.at(-1)!, ...blendClear(packs),
    damageRate: mean("damageRate"), shockRate: mean("shockRate"), weightedShockMagnitude: mean("weightedShockMagnitude"),
    contactsPerSecond: mean("contactsPerSecond"), attackUptime: mean("attackUptime"), packTargets: mean("packTargets"), recovered: mean("recovered"),
  };
  const boss = combat.boss.result;

  // Compare the aura alone with full contact at the same copy and target
  // caps. Other Ignites can still displace it in the actual damage total.
  const full = copies && spectre.options?.conditions?.legionActive && spectre.options.gems?.legion
    ? legionStats(spectre.life, viabilityLevel).ignite / attackReference : 0;
  const legionContact = full ? {
    clear: clearScenarios.reduce((sum, scene, i) => sum + scene.weight * (packs[i].legion ?? 0), 0)
      / (full * clearScenarios.reduce((sum, scene) => sum + scene.weight * Math.min(copies, scene.targets), 0)),
    boss: (boss.legion ?? 0) / full,
  } : undefined;

  const activeLineup = copies > 0;
  const movement = movementScenario(spectre);
  const moving = active.some(skill => skill.tags.includes("Movement"));
  const leech = Boolean(spectre.kit?.physicalAttackLifeLeechPercent);
  const exposure = active.some(skill => skill.oilExposurePercent);
  const corruptedBlood = active.some(skill => skill.corruptedBloodStacks || skill.corruptedBloodDamagePercent);
  // Per-copy Spirit is already accounted for in lineup damage. Only count its effect once.
  const taken = frenzyEffect(spectre.options?.gems)?.taken ?? 0;
  const durability = activeLineup ? survivalFactor(spectre, taken) : 0;
  const clearLife = category("Survivability", 2, durability, "");
  const bossLife = category("Survivability", 10, durability, "");
  const shared = [
    category("Mobility", 15, activeLineup ? (movement.speed + (moving ? 6 : 0)) / 60 : 0,
      `${movement.speed === spectre.movementSpeed ? "Base" : "Stance"} movement ${movement.speed}${moving ? " · movement skill" : ""}`),
    category("Utility", 5, activeLineup ? (exposure ? 0.7 : 0) + (corruptedBlood ? 0.35 : 0) : 0,
      [exposure && "Elemental Exposure", corruptedBlood && "Corrupted Blood"].filter(Boolean).join(" · ") || "Other debuffs not modeled"),
  ];
  const bossStrength = bossStrengthFor(boss.output);
  const rotations = new Set(packs.map(actionNames));
  const clearDelivery = category("Clear delivery", 78, clearStrength(clear.output),
    `${rotations.size === 1 ? actionNames(clear) : "Varies by encounter"} · ${clear.contactsPerSecond.toFixed(2)} pack contacts/s`);
  const bossDelivery = category("Boss delivery", 70, bossStrength,
    `${actionNames(boss)} · ${boss.contactsPerSecond.toFixed(2)} hits/s`);
  const sharedPoints = shared.reduce((sum, item) => sum + item.points, 0);
  const clearScore = sharedPoints + clearLife.points + clearDelivery.points;
  const bossScore = sharedPoints + bossLife.points + bossDelivery.points;
  // Keep half-points in the breakdown until the two displayed scores are averaged.
  const weighted = [clearDelivery, bossDelivery].map(item => ({
    ...item, max: item.max / 2, points: item.points / 2,
  }));
  const life = {
    label: clearLife.label, max: (clearLife.max + bossLife.max) / 2, points: (clearLife.points + bossLife.points) / 2,
    reason: `${spectre.life}% base life${taken ? ` · ${taken}% more damage taken` : ""}${leech ? " · life leech" : ""} · Clear ${clearLife.points}/${clearLife.max} · Bossing ${bossLife.points}/${bossLife.max}`,
  };
  return {
    score: Math.round((clearScore + bossScore) / 2),
    categories: [...weighted, ...shared, life], basis, copies, budget, spiritCost, reservationEfficiency,
    combat: {
      legionContact,
      clear: { ...clear, score: clearScore, packs: packs.map((p, i) => ({
        ...clearScenarios[i], ...p, score: sharedPoints + clearLife.points + Math.round(clearDelivery.max * clearStrength(p.output)),
      })) },
      boss: { ...boss, score: bossScore },
    },
  };
}

function actionNames(scene: ReturnType<typeof rotationDelivery>["result"]) {
  return scene.openingSkill ? `${scene.skill} + ${scene.openingSkill}` : scene.skill;
}

export type SpectreViability = ReturnType<typeof scoreSpectre>;
