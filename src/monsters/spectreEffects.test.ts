import { describe, expect, it } from "vitest";
import { catalog, groupSpectres, type Spectre } from "./spectreCatalog";
import { effectOutput, hitEffects, applyEffects, type CombatOptions, type DamageDelivery } from "./spectreEffects";
import { scoreLineup } from "./spectreLineups";
import { scoreSpectre } from "./spectreViability";
import { bossingScoreRange } from "./spectreBossingRange";

function example(name: string, variant?: string) {
  return catalog.entries.find(e => e.name === name && (!variant || e.variant === variant))!;
}

function rate(source: Spectre, options: CombatOptions = {}) {
  const entry = { ...source, options };
  return { ...entry, viability: scoreSpectre(entry, 450, { reservationEfficiency: 40 }) };
}

describe("Spectre combat comparisons", () => {
  it("groups only the filtered variants and follows their selected order", () => {
    const a = example("Blood Zealot", "Vaal Zealot Spear Blood");
    const b = example("Blood Zealot", "Vaal Zealot Spear Blood Bloodied");
    const other = example("Serrated Vermin");
    expect(groupSpectres([b, other, a], true)).toEqual([[b, a], [other]]);
    expect(groupSpectres([a, other], true)).toEqual([[a], [other]]);
    expect(groupSpectres([b, other, a], false)).toEqual([[b], [other], [a]]);
  });

  it("times complete sequences and counts uncertain extra strikes on packs only", () => {
    const dog = rate(example("Subservant"));
    expect(dog.viability.combat.clear).toMatchObject({ interval: 1.166, combo: true });
    expect(dog.viability.combat.boss).toMatchObject({ interval: 1.166, bossFirstContactOnly: true });
    expect(bossingScoreRange(dog).max).toBeGreaterThan(dog.viability.combat.boss.score);
    const ant = rate(example("Serrated Vermin"));
    expect(ant.viability.combat.boss.interval).toBeCloseTo((0.933 + 0.466) / 2);
    expect(example("Bound Flayed").kit?.combatSkills.find(s => s.id === "MeleeAtAnimationSpeed")?.animationHits).toBeUndefined();
    const staff = example("Twilight Overseer");
    expect(rate(staff).viability.combat.boss.interval).toBe(1);
    expect(rate(staff, { fullClip: true }).viability.combat.boss.interval).toBe(2.4);
  });

  it("requires explicit poison chance, eligible damage and a later source of life loss for Corrupted Blood", () => {
    const base = { fire: 0, physical: 100, chaos: 0 };
    expect(hitEffects({ tags: [] }, base, 1, 1, 100)).toBeUndefined();
    const venom = hitEffects({ tags: [], poisonChance: 100 }, base, 1, 1, 100);
    const pool: DamageDelivery = { damageRate: 100, shockRate: 0, weightedShockMagnitude: 0 };
    applyEffects(pool, venom, 1, 1, 100);
    const one = effectOutput(pool, 1, 8).poison;
    expect(one).toBeGreaterThan(0);
    applyEffects(pool, venom, 100, 100, 10000);
    expect(effectOutput(pool, 1, 8).poison).toBeGreaterThan(one);
    expect(effectOutput(pool, 1, 8).poison).toBeLessThanOrEqual(20);

    const blood: DamageDelivery = { damageRate: 100, shockRate: 0, weightedShockMagnitude: 0 };
    applyEffects(blood, hitEffects({ tags: [], corruptedBloodDamagePercent: 100 }, base, 1, 1, 100), 1, 1, 100);
    expect(effectOutput(blood, 1, 8).blood).toBe(0);
    blood.damageRate += 30;
    expect(effectOutput(blood, 1, 8).blood).toBe(30);
    blood.damageRate += 100;
    expect(effectOutput(blood, 1, 8).blood).toBe(100);
    const stag = example("Forgotten Stag", "Fallen Stag");
    expect(rate(stag).viability.combat.boss.blood).toBe(0);
    expect(rate(stag, { followUp: true }).viability.combat.boss.blood).toBeGreaterThan(0);
  });

  it("keeps pierce and splash on packs and respects projectile penalties and eligibility", () => {
    const spark = example("Chaos Zealot", "Spark");
    const normal = rate(spark).viability;
    const pierce = rate(spark, { pierce: true }).viability;
    expect(pierce.combat.clear.output).toBeGreaterThan(normal.combat.clear.output);
    expect(pierce.combat.boss.output).toBe(normal.combat.boss.output);
    const multi = rate(spark, { multishot: true }).viability.combat;
    expect(multi.boss.interval).toBeCloseTo(1.5);
    expect(multi.boss.output).toBeLessThan(normal.combat.boss.output);
    const wasp = example("Plague Harvester");
    const splash = rate(wasp, { splash: true }).viability.combat;
    expect(splash.clear.packTargets).toBeGreaterThan(1);
    expect(splash.boss.output).toBe(rate(wasp).viability.combat.boss.output);
    expect(rate(wasp, { multishot: true }).viability.combat).toEqual(rate(wasp).viability.combat);
    expect(rate(wasp, { rapid: true }).viability.combat.boss.interval).toBeCloseTo(splash.boss.interval / 1.2);
    const guard = example("Vaal Guard", "Grenade");
    expect(rate(guard, { pierce: true }).viability.combat.clear.output).toBe(rate(guard).viability.combat.clear.output);
    const crawler = example("Boneflesh Crawler");
    const leap = rate(crawler, { engage: true }).viability.combat;
    expect(leap.clear.attackUptime).toBeGreaterThan(rate(crawler).viability.combat.clear.attackUptime);
    expect(leap.clear.interval).toBe(rate(crawler).viability.combat.clear.interval);
  });

  it("combines applications across members without giving each group its own ailment cap", () => {
    for (const [source, effect] of [
      [example("Winged Fiend"), "poison"],
      [example("Fiery Zealot", "Vaal Zealot Spear Fire Bloodied"), "ignite"],
    ] as const) {
      const one = scoreLineup([{ spectre: source, copies: 10 }]).boss;
      const two = scoreLineup([{ spectre: source, copies: 5 }, { spectre: source, copies: 5 }]).boss;
      expect(one[effect]).toBeGreaterThan(0);
      expect(one.output).toBeCloseTo(two.output, 9);
      expect(rate(source, { hitsOnly: true }).viability.combat.boss[effect]).toBe(0);
    }
  });

  it("agrees with the lineup builder across the entire catalog with and without scenarios", () => {
    for (const options of [{}, { pierce: true, rapid: true, multishot: true, splash: true, fullClip: true, engage: true, followUp: true }]) {
      for (const source of catalog.entries) {
        const entry = rate(source, options);
        const { copies, combat } = entry.viability;
        const single = scoreLineup([{ spectre: entry, copies }]);
        for (const mode of ["clear", "boss"] as const) {
          if (!(Math.abs(combat[mode].output - single[mode].output) < 1e-8
            && combat[mode].score >= 0 && combat[mode].score <= 100 && combat[mode].output >= 0)) {
            throw new Error(entry.id + " " + mode);
          }
        }
      }
    }
  });
});
