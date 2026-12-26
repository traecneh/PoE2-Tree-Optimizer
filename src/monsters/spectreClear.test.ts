import { describe, it, expect } from "vitest";
import { catalog } from "./spectreCatalog";
import { clearProfile, clearScenarios, engagementUptime, screenUptime, volleyCoverage } from "./spectreClear";
import { lineupGroupDelivery, scoreSpectre } from "./spectreViability";
import { scoreLineup } from "./spectreLineups";
import { medianProjectileSpeed, supportRules } from "./spectreSkills";

const spark = catalog.entries.find(e => e.name === "Chaos Zealot" && e.variant === "Spark")!;
const shot = { tags: ["Spell", "Projectile"] };

describe("Clear encounters", () => {
  it("uses Steam evidence only for matched projectiles and delayed effects", () => {
    const fiery = catalog.entries.find(s => s.variant === "Vaal Zealot Spear Fire Bloodied")!;
    const chaotic = catalog.entries.find(s => s.variant === "Vaal Zealot Spear Chaos")!;
    const fire = fiery.kit!.combatSkills.find(s => s.name === "Fire Projectile")!;
    const storm = fiery.kit!.combatSkills.find(s => s.name === "Fire Storm")!;
    const mortar = chaotic.kit!.combatSkills.find(s => s.name === "Chaos Mortar")!;
    const bolt = spark.kit!.combatSkills.find(s => s.name === "Spark")!;
    expect(storm.clearEvidence?.impactMs).toBe(2600);
    expect(clearProfile(storm).packs[0].delay).toBe(2.6);
    expect(mortar.clearEvidence).toMatchObject({ speed: 1000, ballisticTarget: true });
    expect(clearProfile(mortar).packs[2].delay).toBe(.5);
    expect(clearProfile(fire).packs[2].delay).toBe(0);
    expect(fire.clearEvidence?.speed).toBe(1350);
    expect(bolt.clearEvidence?.speed).toBe(560);
    expect(clearProfile(fire, { relativeSpeed: true }).packs[2].travel)
      .toBeCloseTo(.5 * medianProjectileSpeed / 1350);
    expect(clearProfile(shot, { relativeSpeed: true })).toEqual(clearProfile(shot));
  });

  it("uses sustained cooldowns while reserving the opener animation only on casts", () => {
    const basic = { id: "basic", name: "Strike", tags: ["Attack"], attackHit: true, animationCastMs: 1000 };
    const burst = { ...basic, id: "burst", name: "Burst", cooldownMs: 10000, attackDamagePercent: 500 };
    const source = { ...spark, kit: { skills: [], combatSkills: [basic, burst] } };
    const practical = scoreSpectre(source, 450).combat;
    const ideal = scoreSpectre({ ...source, options: { idealClear: true } }, 450).combat;
    expect(practical.clear).toMatchObject({ openingSkill: "Burst", openingInterval: 10, carriedCooldown: true });
    expect(ideal.clear.openingInterval).toBe(5);
    expect(lineupGroupDelivery(source, 5).packs[0].map(p => p.share)).toEqual([.9, .1]);
    expect(practical.clear.output).toBeLessThan(ideal.clear.output);
    expect(practical.boss.output).toBe(ideal.boss.output);
  });

  it("reduces poison time on fresh targets independently of ballistic misses", () => {
    const poison = { id: "venom", tags: ["Attack"], attackHit: true, poisonChance: 100, animationCastMs: 1000 };
    const e = { ...spark, kit: { skills: [], combatSkills: [poison] } };
    const base = scoreSpectre(e).combat.clear;
    const ideal = scoreSpectre({ ...e, options: { idealClear: true } }).combat.clear;
    expect(base.damageRate).toBe(ideal.damageRate);
    expect(base.poison).toBeGreaterThan(0);
    expect(base.poison).toBeLessThan(ideal.poison);
  });

  it("recovers only overlapping first contacts before a projectile expires", () => {
    const lingering = { ...shot, monsterSpark: true, durationMs: 2000 };
    const pack = clearProfile(lingering).packs[2];
    expect(volleyCoverage(pack, 32, 1).recovered).toBe(0);
    expect(volleyCoverage(clearProfile(shot).packs[2], 32, 16).recovered).toBe(0);
    const covered = volleyCoverage(pack, 32, 16);
    expect(covered.recovered).toBeGreaterThan(0);
    expect(covered.contacts).toBeLessThanOrEqual(16);
    expect(covered.contacts - covered.recovered).toBeCloseTo(32 * (1 - (31 / 32) ** 16));
    const piercing = volleyCoverage(clearProfile(lingering, { pierce: true }).packs[2], 32, 16);
    expect(piercing.weighted).toBeGreaterThan(covered.weighted);
    expect(piercing.weighted).toBeLessThan(piercing.contacts);
    const expired = clearProfile({ ...lingering, durationMs: 200 }, { phasing: true }).packs[2];
    expect(volleyCoverage(expired, 32, 16).contacts).toBe(0);
  });

  it("weights each encounter's independent output before scoring", () => {
    const v = scoreSpectre(spark, 450, { reservationEfficiency: 40 });
    const { clear } = v.combat;
    expect(v.copies).toBe(16);
    expect(clear.packs.map(p => [p.targets, p.weight])).toEqual([[8, .25], [16, .35], [32, .40]]);
    const [small, dense, screen] = clear.packs;
    expect(small.openingSkill).toBe("Lightning Blast");
    expect(screen.openingSkill).toBe("Spark Nova");
    const output = small.output * .25 + dense.output * .35 + screen.output * .4;
    expect(clear.output).toBeCloseTo(output, 10);
    expect(clear.score).toBe(13 + 1 + Math.round(78 * output / (10 + output)));
    expect(scoreSpectre(spark, 0).combat.clear.packs.every(p => !p.score && !p.output)).toBe(true);
  });

  it("only charges approach time beyond the assumed spell range", () => {
    const [small, dense, screen] = clearScenarios;
    expect(engagementUptime(screen)).toBe(1);
    expect(engagementUptime(screen, 50)).toBe(1);
    expect(engagementUptime(small, -35)).toBe(1);
    expect(engagementUptime(dense, -35)).toBe(1);
    expect(engagementUptime(screen, -35)).toBeCloseTo(1 - .35 ** 2 / 2);
    expect(engagementUptime(screen, -65)).toBeLessThan(engagementUptime(screen, -35));
  });

  it("discounts extra aimed shots while preserving novas, Spark and pierce paths", () => {
    const volley = { ...shot, extraProjectiles: 3 };
    const aimed = clearProfile(volley, { pierce: true });
    const ideal = clearProfile(volley, { pierce: true, idealClear: true });
    for (const [i, pack] of aimed.packs.entries()) {
      expect(pack.targetsPerCast).toBeLessThan(ideal.packs[i].targetsPerCast);
      expect(pack.piercePaths!.at(-1)! * clearScenarios[i].targets).toBeCloseTo(pack.targetsPerCast);
    }
    for (const flag of [{ projectileNova: true }, { monsterSpark: true }]) {
      expect(clearProfile({ ...volley, ...flag }, { pierce: true }).packs).toEqual(ideal.packs);
    }
  });

  it("reserves an opener once and divides only regular attack time between usable attacks", () => {
    const v = scoreSpectre(spark, 450, { reservationEfficiency: 40 });
    expect(v.combat.clear.packs[2].alternatives.map(a => a.skill)).toEqual(["Basic Attack"]);
    const shares = lineupGroupDelivery(spark, v.copies).packs[2].map(p => p.share);
    expect(shares).toEqual([.76 * .75, .24, .76 * .25]);
    expect(shares.reduce((a, b) => a + b)).toBeCloseTo(1);
  });

  it("weights a chance for eight extra shots, excluding attacks, locked counts and incompatible summons", () => {
    expect(supportRules).toMatchObject({ wildshardsChance: .25, wildshardsProjectiles: 8 });
    const options = { wildshards: true };
    const rolled = clearProfile(shot, options, true);
    for (const [i, { targets }] of clearScenarios.entries()) {
      const miss = 1 - 1 / targets;
      expect(rolled.packs[i].targetsPerCast).toBeCloseTo(targets * (1 - .75 * miss - .25 * miss ** 9), 10);
    }
    expect(clearProfile(shot, options).supports).toBe("");
    expect(clearProfile({ ...shot, projectileOverride: 2 }, options, true).supports).toBe("");
    expect(clearProfile({ tags: ["Attack", "Projectile"] }, options, true).supports).toBe("");
    expect(clearProfile(shot, { ...options, multishot: true }, true)).toEqual(rolled);
    expect(clearProfile(shot, { ...options, pierce: true }, true).packs[2].targetsPerCast)
      .toBeGreaterThan(rolled.packs[2].targetsPerCast);
  });

  it("applies increased speed additively and accounts for Phasing's six-metre exclusion", () => {
    const spell = { ...shot, projectileSpeedPercent: -30, monsterSpark: true, durationMs: 2000 };
    const plain = clearProfile(spell);
    const speed = clearProfile(spell, { acceleration: true });
    const phase = clearProfile(spell, { phasing: true });
    expect(plain.packs[2].travel / speed.packs[2].travel).toBeCloseTo(1.1 / .7);
    expect(speed.packs.every(p => p.reachable === 1)).toBe(true);
    expect(phase.packs.map(p => p.reachable)).toEqual([.25, .5, .7]);
    expect(clearProfile(spell, { acceleration: true, phasing: true })).toEqual(phase);
    expect(clearProfile({ ...spell, durationMs: 100 }, { phasing: true }).packs[2].reachable).toBe(0);
    expect(clearProfile({ ...shot, durationMs: 100 }).packs[2].reachable).toBe(1);
    expect(clearProfile({ ...shot, fuseMs: 500 }, { acceleration: true }).packs[0].travel).toBe(0);
  });

  it("only lets verified lingering projectiles offset part of travel time", () => {
    const [small, , screen] = clearScenarios;
    expect(screenUptime(.7, small, 1.2, 2)).toBe(.7);
    const normal = screenUptime(.7, screen, 1.2);
    expect(screenUptime(.7, screen, 1.2, 1)).toBe(normal);
    expect(screenUptime(.7, screen, 1.2, 2)).toBeGreaterThan(normal);
    expect(screenUptime(.7, screen, 1.2, 2)).toBeLessThan(.7);
  });

  // Run each setting independently so the time limit covers one full catalog pass.
  for (const [setting, options] of [
    ["default settings", {}],
    ["relative projectile speed", { relativeSpeed: true }],
    ["Wildshards and phasing", { wildshards: true, phasing: true }],
    ["Wildshards, acceleration and pierce", { wildshards: true, acceleration: true, pierce: true }],
  ] as const) {
    it(`keeps the full catalog in sync with the builder without extra boss hits or reservation for ${setting}`, () => {
      for (const source of catalog.entries) {
        const base = scoreSpectre(source, 450, { reservationEfficiency: 40 });
        const spectre = { ...source, options };
        const v = scoreSpectre(spectre, 450, { reservationEfficiency: 40 });
        const { clear, boss } = v.combat;
        const ideal = scoreSpectre({ ...source, options: { ...options, idealClear: true } }, 450, { reservationEfficiency: 40 });
        const lineup = scoreLineup([{ spectre, copies: v.copies }]);
        const idealLineup = scoreLineup([{ spectre: { ...spectre, options: { ...options, idealClear: true } }, copies: v.copies }]);
        if (!(base.copies === v.copies && base.combat.boss.output === boss.output && base.combat.boss.score === boss.score
          && ideal.combat.boss.output === boss.output && ideal.combat.clear.output >= clear.output - 1e-9
          && v.categories.reduce((sum, c) => sum + c.max, 0) === 100
          && v.categories.reduce((sum, c) => sum + c.points, 0) === (clear.score + boss.score) / 2
          && Math.abs(clear.output - lineup.clear.output) < 1e-9
          && Math.abs(ideal.combat.clear.output - idealLineup.clear.output) < 1e-9
          && clear.packs.every(p => Number.isFinite(p.output) && p.output >= 0 && p.score >= 0 && p.score <= 100))) {
          throw Error(source.id);
        }
      }
    }, 15000);
  }
});
