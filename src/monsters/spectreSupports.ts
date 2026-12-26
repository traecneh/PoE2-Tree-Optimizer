import { autoSupportRules as rules, supportRules, ailmentRules, minionLifeAt, type CombatSkill } from "./spectreSkills";
import type { CombatOptions, SupportConditions } from "./spectreEffects";

// The order is also the bit order for compact search results. Entries sharing
// a family cannot be linked to the same skill.
export const supportPool = {
  frenzy: ["Feeding Frenzy I", "frenzy"],
  frenzy2: ["Feeding Frenzy II", "frenzy"],
  muster: ["Muster", "muster"],
  rapid: ["Rapid Attacks II", "attackSpeed"],
  casting: ["Rapid Casting II", "castSpeed"],
  rage: ["Rage III", "rage"],
  splash: ["Minion Splash II", "splash"],
  heavy: ["Heavy Swing", "heavy"],
  heft: ["Heft", "heft"],
  pure: ["Pure Brutality", "brutality"],
  brutality: ["Brutality II", "brutality"],
  wildshards: ["Wildshards II", "extra"],
  multishot: ["Multishot II", "extra"],
  pierce: ["Pierce III", "pierce"],
  acceleration: ["Projectile Acceleration", "speed"],
  esh: ["Esh’s Radiance", "breachlord"],
  uul: ["Uul-Netol’s Embrace", "breachlord"],
  fire: ["Fire Attunement", "fire"],
  lightning: ["Lightning Attunement", "lightning"],
  cold: ["Cold Attunement", "cold"],
  chaos: ["Chaos Attunement", "chaos"],
  impale: ["Impale", "impale"],
  legion: ["Infernal Legion II", "legion"],
  tecrod: ["Tecrod’s Revenge", "lastGasp"],
  execute: ["Execute III", "execute"],
} as const;
export type SupportKey = keyof typeof supportPool;
export const supportKeys = Object.keys(supportPool) as SupportKey[];
export const supportLimit = 5;
export type SupportSet = Partial<Record<SupportKey, boolean>>;

export function supportList(mask: number) {
  return supportKeys.filter((_, i) => mask & (1 << i));
}

export function supportOptions(mask: number, types: number, options?: CombatOptions): CombatOptions {
  const { idealClear, relativeSpeed, fullClip, engage, followUp, hitsOnly } = options ?? {};
  const gems: SupportSet = {};
  for (let i = 0; i < supportKeys.length; i++) if (mask & (1 << i)) gems[supportKeys[i]] = true;
  return { conditions: options?.conditions, idealClear, relativeSpeed, fullClip, engage, followUp, hitsOnly, ...gems, gems, types };
}

export function frenzyEffect(g?: SupportSet) {
  if (g?.frenzy2) return rules.frenzy[1];
  if (g?.frenzy) return rules.frenzy[0];
}

export type HitTotals = { total: number; physical: number; fire: number; lightning: number; chaos: number; physicalMax: number; totalMax: number };
const factor = (percent: number) => 1 + percent / 100;

export function executeFactor(gems?: SupportSet, conditions?: SupportConditions) {
  if (!gems?.execute) return 1;
  return (conditions?.selfLow ? factor(rules.execute.self) : 1)
    * (conditions?.targetLow ? factor(rules.execute.target) : 1);
}

export function summonMultiplier(gems: SupportSet | undefined, types: number) {
  return factor(frenzyEffect(gems)?.damage ?? 0) * (gems?.muster ? factor(rules.muster * types) : 1);
}

// The skill's own conversion has already happened. All "gain as" supports
// read that same hit, then modifiers apply to the destination type. No chains.
export function supportedHit(base: HitTotals, melee: boolean, gems: SupportSet, types: number) {
  const all = summonMultiplier(gems, types);
  const extraPhys = gems.brutality ? base.total * rules.brutality / 100 : 0;
  const physical = (base.physical + extraPhys + (gems.heft ? (base.physicalMax + (gems.brutality ? base.totalMax * rules.brutality / 100 : 0)) * rules.heft / 200 : 0))
    * (gems.pure ? factor(rules.pure) : 1) * (melee && gems.heavy ? factor(rules.swing) : 1);
  const elemental = gems.pure ? 0 : gems.brutality ? factor(rules.brutalityPenalty) : 1;
  const firePenalty = gems.fire ? factor(rules.firePenalty) : 1;
  const lightningPenalty = gems.lightning ? factor(rules.lightningPenalty) : 1;
  const coldPenalty = gems.cold ? factor(rules.coldPenalty) : 1;
  const fire = (base.fire + (gems.fire ? base.total * rules.fire / 100 : 0)) * elemental * lightningPenalty * coldPenalty;
  const lightning = (base.lightning + (gems.lightning ? base.total * rules.lightning / 100 : 0)) * elemental * firePenalty * coldPenalty;
  const cold = (Math.max(0, base.total - base.fire - base.lightning - base.chaos - base.physical)
    + (gems.cold ? base.total * rules.cold / 100 : 0)) * elemental * firePenalty * lightningPenalty;
  const chaos = gems.pure ? 0 : base.chaos + (gems.chaos ? base.total * rules.chaos / 100 : 0)
    + (gems.esh ? base.lightning * rules.esh / 100 : 0) + (gems.uul ? base.physical * rules.uul / 100 : 0);
  return { total: (physical + fire + lightning + cold + chaos) * all,
    physical: physical * all, fire: fire * all, lightning: lightning * all, chaos: chaos * all };
}

// Damage over time doesn't roll a new hit, convert, gain extra damage,
// or apply on-hit effects. Pure Brutality can still remove non-physical DoT.
export function supportedPersistent(type: string, power: number, gems: SupportSet | undefined, types: number) {
  if (!gems) return power;
  const total = power * summonMultiplier(gems, types);
  if (type === "physical") return total * (gems.pure ? factor(rules.pure) : 1);
  if (gems.pure) return 0;
  if (type === "chaos") return total;
  return total * (gems.brutality ? factor(rules.brutalityPenalty) : 1)
    * (gems.fire && type !== "fire" ? factor(rules.firePenalty) : 1)
    * (gems.cold && type !== "cold" ? factor(rules.coldPenalty) : 1)
    * (gems.lightning && type !== "lightning" ? factor(rules.lightningPenalty) : 1);
}

// This is the fire-equivalent base for a non-hit Ignite, not an additional
// hit. Resistances, recovery and time in range are character-dependent.
export function legionStats(lifePercent: number, level: number) {
  const life = minionLifeAt(lifePercent, level);
  const fire = life * rules.legion.igniteBase;
  return { life, fire, ignite: fire * ailmentRules.ignitePerSecond, self: life * rules.legion.selfPerSecond };
}

// Only the initiating action pays time. A linked payload never pays again.
export function supportedSpeed(skill: CombatSkill, options?: CombatOptions) {
  const attack = skill.tags.includes("Attack");
  const melee = attack && skill.tags.includes("Melee");
  const gems = options?.gems;
  const rapid = attack && options?.rapid ? supportRules.attackSpeed : 0;
  const casting = !attack && skill.tags.includes("Spell") && gems?.casting ? rules.casting / 100 : 0;
  const tecrod = gems?.tecrod && options?.conditions?.undying && (attack || skill.tags.includes("Spell")) ? rules.tecrod.speed : 0;
  const souls = tecrod ? Math.min(rules.souls.limit, Math.max(0, Math.floor(options?.conditions?.souls ?? 0))) : 0;
  return (1 + rapid + casting + tecrod + souls * rules.souls.speed) * (melee && gems?.heavy ? factor(rules.swingSpeed) : 1);
}

// Start empty for each encounter. One gain per connected swing (the model
// already floors actions at 500 ms). Never multiply Rage by pack size, combo
// windows or copy count. Only credit the speed bonus during the ramp.
export function rageRamp(swings: number, interval: number) {
  const limit = rules.maxRage / rules.rage;
  if (!(swings > 1) || interval > rules.rageDelay) return { damage: 1, speed: 1 };
  if (!Number.isFinite(swings)) return { damage: factor(rules.maxRage), speed: 1 };
  const count = Math.min(limit, swings);
  const whole = Math.floor(count);
  const gains = whole * (whole - 1) / 2 + (count - whole) * whole + (swings - count) * limit;
  return { damage: factor(rules.rage * gains / swings), speed: factor(rules.rageSpeed * count / swings) };
}
