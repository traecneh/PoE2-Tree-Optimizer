import { ailmentRules as rules, type CombatSkill } from "./spectreSkills";

export type CombatOptions = {
  fullClip?: boolean;
  engage?: boolean;
  followUp?: boolean;
  pierce?: boolean;
  multishot?: boolean;
  rapid?: boolean;
  splash?: boolean;
  hitsOnly?: boolean;
};

// All quantities use the same attack/spell normalization as the parent hit.
// A single target has one active Ignite and one Poison. Aggregate application
// rates before computing uptime, including across different lineup members.
export function hitEffects(skill: CombatSkill, hit: { fire: number; physical: number; chaos: number },
  scale: number, multiplier: number, threshold: number) {
  const fire = skill.neverIgnite ? 0 : hit.fire + (skill.chaosIgnites ? hit.chaos : 0);
  const poison = skill.poisonChance ? hit.physical + hit.chaos + (skill.firePoisons ? hit.fire : 0) : 0;
  const blood = Math.max(0, skill.corruptedBloodDamagePercent ?? 0) / 100;
  if (!(fire || poison || blood)) return;
  const flammability = rules.igniteChanceScale * fire * multiplier / threshold
    * (1 + (skill.igniteChanceIncrease ?? 0) / 100) * (1 + (skill.igniteChanceMore ?? 0) / 100);
  const poisonSeconds = skill.poisonUsesDuration ? (skill.durationMs ?? 0) / 1000 : rules.poisonSeconds;
  return {
    fire: fire * scale * rules.ignitePerSecond * Math.max(0, 1 + (skill.igniteEffectMore ?? 0) / 100),
    flammability: Math.max(0, flammability),
    igniteChance: skill.alwaysIgnite ? 1 : (skill.igniteChance ?? 0) / 100,
    poison: poison * scale * rules.poisonPerSecond * Math.max(0, 1 + (skill.poisonEffectMore ?? 0) / 100),
    poisonChance: Math.min(1, Math.max(0, (skill.poisonChance ?? 0) / 100 * (1 + (skill.poisonChanceIncrease ?? 0) / 100))),
    poisonSeconds, blood,
  };
}

export type DamageDelivery = {
  damageRate: number; shockRate: number; weightedShockMagnitude: number;
  effects?: ReturnType<typeof emptyEffects>;
};

function emptyEffects() {
  return { fireHits: 0, firePower: 0, flammability: 0, ownIgnite: 0,
    poisons: 0, poisonPower: 0, poisonSeconds: 0, blood: 0, inflicting: 0 };
}

export function applyEffects(target: DamageDelivery, effect: ReturnType<typeof hitEffects>, contacts: number,
  damageScale: number, direct: number) {
  if (!effect || contacts <= 0) return;
  const pool = target.effects ??= emptyEffects();
  if (effect.fire) {
    pool.fireHits += contacts;
    pool.firePower += effect.fire * damageScale;
    pool.flammability += effect.flammability * damageScale;
    pool.ownIgnite += contacts * effect.igniteChance + effect.flammability * damageScale;
  }
  if (effect.poison && effect.poisonSeconds) {
    const rate = contacts * effect.poisonChance;
    pool.poisons += rate;
    pool.poisonPower += effect.poison * damageScale * effect.poisonChance;
    pool.poisonSeconds += rate * effect.poisonSeconds;
  }
  if (effect.blood) {
    pool.blood += direct * effect.blood;
    pool.inflicting += direct;
  }
}

export function addDelivery(target: DamageDelivery, src: DamageDelivery, share = 1) {
  target.damageRate += src.damageRate * share;
  target.shockRate += src.shockRate * share;
  target.weightedShockMagnitude += src.weightedShockMagnitude * share;
  if (!src.effects || !share) return;
  const a = target.effects ??= emptyEffects(), b = src.effects;
  a.fireHits += b.fireHits * share;
  a.firePower += b.firePower * share;
  a.flammability += b.flammability * share;
  a.ownIgnite += b.ownIgnite * share;
  a.poisons += b.poisons * share;
  a.poisonPower += b.poisonPower * share;
  a.poisonSeconds += b.poisonSeconds * share;
  a.blood += b.blood * share;
  a.inflicting += b.inflicting * share;
}

// Expected fraction of a fresh encounter with an application in the last
// duration seconds. Suppresses linear stacking and counts no post-pack tail.
function uptime(rate: number, duration: number, window: number) {
  if (!(rate > 0 && duration > 0)) return 0;
  if (!Number.isFinite(window)) return -Math.expm1(-rate * duration);
  const t = Math.min(duration, window);
  return Math.max(0, (t + Math.expm1(-rate * t) / rate
    - (window - t) * Math.expm1(-rate * duration)) / window);
}

export function effectOutput(delivery: DamageDelivery, targets: number, window: number) {
  const pool = delivery.effects;
  let ignite = 0, poison = 0, blood = 0;
  if (pool?.fireHits) {
    // Approximate earlier Flammability stacks with the mean elapsed duration.
    // The current hit contributes before its own roll, even on a fresh target.
    const duration = Math.min(window, rules.flammabilitySeconds);
    const previous = pool.flammability / targets * duration * (1 - duration / (2 * window));
    const chance = Math.min(1, pool.ownIgnite / pool.fireHits + previous);
    ignite = pool.firePower / pool.fireHits * targets * uptime(pool.fireHits / targets * chance, rules.igniteSeconds, window);
  }
  if (pool?.poisons) {
    poison = pool.poisonPower / pool.poisons * targets * uptime(pool.poisons / targets, pool.poisonSeconds / pool.poisons, window);
  }
  // 1.0 Corrupted Blood is life loss on subsequent damage. An applying hit
  // cannot consume its own pool. This is a sustained estimate before recovery.
  if (pool?.blood) blood = Math.min(pool.blood, Math.max(0, delivery.damageRate - pool.inflicting));
  return { ignite, poison, blood };
}
