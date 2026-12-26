import { describe, expect, it } from "vitest";
import { catalog } from "./spectreCatalog";
import { bestCycle, cycleTiming, defaultCycle, suggestedCycleMask } from "./spectreCycle";
import { leechAmount, prepareRecovery, recoveryWindow, simulateDrain, totalFireResistance } from "./spectreRecovery";
import { leechResistanceAt } from "./spectreSkills";
import { supportOptions } from "./spectreSupports";
import { scoreSpectre } from "./spectreViability";

const wasp = catalog.entries.find(e => e.name === "Gargantuan Wasp")!;
const archer = catalog.entries.find(e => e.id === "cultist-archer")!;
const cfg = { budget: 450, reservationEfficiency: 40, movementMode: "run" as const, types: 1, options: {} };
const fixed = supportOptions(suggestedCycleMask, 1).gems!;
const recovery = prepareRecovery(wasp, 1, defaultCycle)!;

describe("Infernal Legion recovery", () => {
  it("uses the summoned form, adds Legion once, and accepts a total override", () => {
    expect(totalFireResistance(wasp, "auto")).toBe(-10);
    expect(totalFireResistance(wasp, 20)).toBe(20);
    expect(totalFireResistance(archer, "auto")).toBe(20);
    const resistant = catalog.entries.find(e => e.kit?.fireResistance === 75)!;
    expect(totalFireResistance(resistant, "auto")).toBe(75);
    expect(prepareRecovery(archer, 1, defaultCycle)).toBeUndefined();
    expect(prepareRecovery(wasp, 1, { ...defaultCycle, recoveryAttack: "off" })).toBeUndefined();
    expect(leechResistanceAt(65)).toBeCloseTo(0.7884);
    expect(leechResistanceAt(80)).toBeCloseTo(0.9204);
    expect(recovery(fixed).fraction).toBeCloseTo(0.0995);
    expect(leechAmount(30000, 60000, 0.1)).toBeCloseTo(2000);
    expect(leechAmount(0, 50000, 0.1)).toBe(0);
  });

  it("uses each link's physical hit and action speed, independent of copy count", () => {
    const base = recovery(fixed);
    expect(base.hit.physical).toBeCloseTo(2993.54, 0);
    expect(base.hit.total).toBe(base.hit.physical);
    const extra = recovery({ ...fixed, uul: true });
    expect(extra.hit.total).toBeGreaterThan(base.hit.total);
    expect(extra.hit.physical).toBe(base.hit.physical);
    expect(recovery({ rapid: true }).speed).toBeCloseTo(1.2);
    expect(recovery({ heavy: true }).speed).toBeCloseTo(0.9);
    expect(cycleTiming(1, -10, 30, base)).toEqual(cycleTiming(7, -10, 30, base));
    expect(cycleTiming(7, -10, 30, recovery({ ...fixed, execute: false })).low)
      .toBeLessThan(cycleTiming(7, -10, 30, base).low);
  });

  it("applies only one leech stream and removes all recovery at full life", () => {
    const input = { life: 100, hit: { physical: 20, total: 20 }, fraction: 1, speed: 1,
      clip: { seconds: 20, contacts: [1, 1], damage: 1 }, gems: {} };
    // Lose 10 before contact. A single effective stream returns 20 over the next second.
    const overlap = simulateDrain(input, 0.1);
    expect(overlap.healthy + overlap.low).toBeCloseTo(12);
    expect(overlap.low).toBeCloseTo(3.5);
    // Return to full life after 0.25s, then lose all 100 with no active leech.
    const capped = simulateDrain({ ...input, hit: { total: 50, physical: 50 } }, 0.1);
    expect(capped.healthy + capped.low).toBeCloseTo(11.25);
    // Recovery can carry the attacker back above 35% before the next drain.
    const twice = simulateDrain({ ...input, clip: { ...input.clip, contacts: [7] } }, 0.1);
    expect(twice.low).toBeCloseTo(4.5);
    expect(twice.healthy + twice.low).toBeCloseTo(12);
  });

  it("reproduces the independent Wasp clip study and distinguishes Starlit Harvester", () => {
    for (const [recoveryAttack, expected] of [["single", 8.1555], ["double", 7.7394], ["combo", 7.3723]] as const) {
      const input = prepareRecovery(wasp, 1, { ...defaultCycle, recoveryAttack })!(fixed);
      const timing = cycleTiming(7, -10, 30, input);
      expect(timing.healthy + timing.low).toBeCloseTo(expected, 3);
      expect(timing.dead).toBeCloseTo(8);
      expect(timing.undying).toBe(20);
    }
    const other = catalog.entries.find(e => e.name === "Starlit Harvester")!;
    expect(other.kit?.recoveryAttacks?.combo.damage).toBeCloseTo(0.2);
    expect(wasp.kit?.recoveryAttacks?.combo.damage).toBeCloseTo(0.4);
    expect(cycleTiming(7, 20, 30, recovery(fixed)).total).toBeCloseTo(12.0547 + 28, 3);
  });

  it("credits no undying time, souls or revival when a set sustains the entire sample", () => {
    const settings = { ...defaultCycle, fireResistance: 75, enemyLevel: 65 };
    const a = bestCycle(wasp, cfg, settings)!.suggested!;
    const b = bestCycle(wasp, cfg, { ...settings, lowAtZero: true, soulsPerSecond: 0 })!.suggested!;
    expect(a.timing).toMatchObject({ triggered: false, total: recoveryWindow, undying: 0, dead: 0, uptime: 1 });
    expect(a.output).toEqual(b.output);
    const options = supportOptions(suggestedCycleMask, 1, { conditions: { legionActive: true } });
    const expected = scoreSpectre({ ...wasp, options }, cfg.budget, cfg);
    expect(a.output.clear).toBeCloseTo(expected.combat.clear.output);
    expect(a.output.boss).toBeCloseTo(expected.combat.boss.output);
  });
});
