import type { Spectre } from "./spectreCatalog";
import type { CombatOptions } from "./spectreEffects";
import { skillHitRanges, type CombatSkill } from "./spectreSkills";
import { frenzyEffect, type SupportSet, supportKeys, supportLimit, supportOptions, supportPool, type SupportKey } from "./spectreSupports";
import { prepareSupportTrial, clearStrength, bossStrengthFor, survivalFactor, scoreSpectre, viabilityLevel, type SpectreViability } from "./spectreViability";

export type SupportGoal = "viability" | "clear" | "boss";
export type SupportResult = { viability: number; clear: number; boss: number; tested: number };
export type SearchInput = Omit<Spectre, "viability">;
export type SupportSearch = {
  budget: number;
  reservationEfficiency: number;
  types: number;
  options: CombatOptions;
  movementMode: NonNullable<Spectre["movementMode"]>;
};

export function hasExecuteHit(s: CombatSkill) {
  return !s.onDeath && !s.noDirectDamage && Boolean(s.attackHit || s.spellHit
    || (s.tags.includes("Attack") && (s.attackDamagePercent ?? 0) > 0));
}

export function eligibleSupports(entry: SearchInput): SupportKey[] {
  const kit = entry.kit;
  if (!kit) return [];
  const skills = kit.combatSkills.filter(s => !s.onDeath && !s.noDirectDamage
    && (!s.inferredImpact || entry.options?.followUp));
  const physical = skills.some(s => (s.attackHit || (s.attackDamagePercent ?? 0) > 0 || s.spellHit)
    && skillHitRanges(s.attackDamagePercent && s.tags.includes("Attack") ? { ...s, attackHit: true } : s,
      entry.damage, viabilityLevel).some(h => h.type === "physical" && h.max > 0));
  const attack = skills.some(s => s.tags.includes("Attack"));
  const spell = skills.some(s => s.tags.includes("Spell"));
  const melee = skills.some(s => s.tags.includes("Melee") && s.tags.includes("Attack"));
  const shots = skills.filter(s => s.tags.includes("Projectile"));
  const extra = kit.additionalProjectilesAllowed ? shots.filter(s => s.projectileOverride === undefined) : [];
  const flight = shots.filter(s => !s.fuseMs);
  const conditions = entry.options?.conditions;
  const allowed: Record<SupportKey, boolean> = {
    execute: Boolean((conditions?.selfLow || conditions?.targetLow) && skills.some(hasExecuteHit)),
    impale: Boolean(attack && !entry.options?.hitsOnly && (conditions?.extractionRate ?? 0) > 0),
    tecrod: Boolean(conditions?.undying && (attack || spell)),
    legion: Boolean(conditions?.legionActive && !entry.options?.hitsOnly),
    frenzy: true, frenzy2: true, muster: true, rapid: attack, casting: spell,
    heavy: melee, rage: melee, splash: skills.some(s => s.strike && s.tags.includes("Melee") && !s.tags.includes("Projectile")),
    // Heft can also modify the damage granted by Brutality II.
    heft: true, pure: physical || skills.some(s => s.persistent?.parts.some(p => p.type === "physical")), brutality: true,
    wildshards: extra.some(s => s.tags.includes("Spell")), multishot: !!extra.length,
    pierce: flight.some(s => !s.noPierce && !s.projectileBounces && !s.projectileAlwaysPierces),
    acceleration: !!flight.length, uul: physical, esh: true,
    fire: true, cold: true, lightning: true, chaos: true,
  };
  return supportKeys.filter(key => allowed[key]);
}

// The displayed score is the primary objective. Retain sub-point delivery
// differences as a tiebreaker instead of sorting close builds alphabetically.
export function supportMerit(value: SpectreViability, goal: SupportGoal) {
  const { clear, boss } = value.combat;
  const c = clearStrength(clear.output);
  const b = bossStrengthFor(boss.output);
  if (goal === "clear") return clear.score + c;
  if (goal === "boss") return boss.score + b;
  return (clear.score + boss.score) + (78 * c + 70 * b) / 150;
}

export function supportCombinations(keys: readonly SupportKey[], visit: (mask: number, slots: number) => void) {
  const pool = keys.map(key => ({ key, bit: 1 << supportKeys.indexOf(key), family: supportPool[key][1] }));
  const taken = new Set<string>();
  const search = (start: number, mask: number, slots: number) => {
    visit(mask, slots);
    if (slots === supportLimit) return;
    for (let i = start; i < pool.length; i++) {
      const { key, bit, family } = pool[i];
      if (taken.has(family)) continue;
      // Pure Brutality erases all gained elemental and chaos damage.
      if ((mask & (1 << supportKeys.indexOf("pure"))) && ["esh", "uul", "fire", "cold", "lightning", "chaos", "legion"].includes(key)) continue;
      taken.add(family);
      search(i + 1, mask | bit, slots + 1);
      taken.delete(family);
    }
  };
  search(0, 0, 0);
}

export function gemMask(...keys: SupportKey[]) {
  return keys.reduce((m, k) => m | (1 << supportKeys.indexOf(k)), 0);
}

// These links change action timing or geometry, so changing one needs a new trial.
export const mechanics = gemMask("rapid", "casting", "rage", "splash", "heavy", "wildshards", "multishot", "pierce", "acceleration", "tecrod");

export function supportScores(entry: SearchInput, gems: SupportSet, shared: number, output: { clear: number; boss: number }) {
  const life = Math.min(1, survivalFactor(entry, frenzyEffect(gems)?.taken ?? 0));
  const c = clearStrength(output.clear), b = bossStrengthFor(output.boss);
  const clear = shared + Math.round(2 * life) + Math.round(78 * c);
  const boss = shared + Math.round(10 * life) + Math.round(70 * b);
  return { clear, boss, overall: Math.round((clear + boss) / 2),
    merits: [clear + boss + (78 * c + 70 * b) / 150, clear + c, boss + b] };
}

export function bestSupports(entry: SearchInput, cfg: SupportSearch): SupportResult {
  const candidate = { ...entry, movementMode: cfg.movementMode, options: supportOptions(0, cfg.types, cfg.options) };
  const base = scoreSpectre(candidate, cfg.budget, cfg);
  const result: SupportResult = { viability: 0, clear: 0, boss: 0, tested: 0 };
  if (!base.copies || base.basis === "No supported hit" || !(base.combat.clear.output || base.combat.boss.output)) return result;
  const goals: SupportGoal[] = ["viability", "clear", "boss"];
  const merits = [-1, -1, -1], slotsUsed = [0, 0, 0];
  const trials = new Map<number, ReturnType<typeof prepareSupportTrial>>();
  const shared = base.categories.filter(c => c.label === "Utility" || c.label === "Mobility").reduce((n,c) => n+c.points, 0);
  const gems: SupportSet = {};
  for (const key of supportKeys) gems[key] = false;
  const pool: SupportKey[] = base.basis === "Base damage estimate"
    ? ["frenzy", "frenzy2", "muster"] : eligibleSupports(candidate);
  // An explicit what-if pins the requested supports in real sockets. The
  // unconstrained ranking never assumes a helper, proximity or a fatal hit.
  const scenario = cfg.options.conditions;
  const pinned: SupportKey[] = [];
  if (scenario?.extractionRate) pinned.push("impale");
  if (scenario?.grenadeHits) pinned.push("multishot");
  if (scenario?.legionActive) pinned.push("legion");
  if (scenario?.undying) pinned.push("tecrod");
  if (scenario?.targetLow || scenario?.selfLow) pinned.push("execute");
  const required = gemMask(...pinned);
  supportCombinations(pool, (mask, slots) => {
    if ((mask & required) !== required) return;
    const key = mask & mechanics;
    let evaluate = trials.get(key);
    if (!evaluate) {
      const options = supportOptions(key, cfg.types, cfg.options);
      evaluate = prepareSupportTrial({ ...candidate, options }, base.copies);
      trials.set(key, evaluate);
    }
    for (let i = 0; i < supportKeys.length; i++) gems[supportKeys[i]] = Boolean(mask & (1 << i));
    const values = supportScores(entry, gems, shared, evaluate(gems)).merits;
    for (let i = 0; i < goals.length; i++) {
      if (values[i] > merits[i] || (values[i] === merits[i] && slots < slotsUsed[i])) {
        result[goals[i]] = mask;
        merits[i] = values[i];
        slotsUsed[i] = slots;
      }
    }
    result.tested++;
  });
  return result;
}
