import { describe, expect, it } from "vitest";
import { catalog } from "./spectreCatalog";
import { bestCycle, cycleTiming, defaultCycle, revivalWaves, soulWindows, suggestedCycleMask } from "./spectreCycle";
import type { SupportConditions } from "./spectreEffects";
import { bestSupports, eligibleSupports, gemMask, type SupportSearch } from "./spectreSupportSearch";
import { executeFactor, supportList, supportOptions, supportedSpeed } from "./spectreSupports";
import { scoreSpectre } from "./spectreViability";

const cfg: SupportSearch = { budget: 450, reservationEfficiency: 40, movementMode: "run", types: 1, options: {} };
const wasp = catalog.entries.find(e => e.name === "Gargantuan Wasp")!;
const archer = catalog.entries.find(e => e.id === "cultist-archer")!;
const guard = catalog.entries.find(e => e.id === "vaal-guard-grenade")!;
const direct = (entry: typeof wasp, mask: number, conditions: SupportConditions) =>
  scoreSpectre({ ...entry, movementMode: cfg.movementMode, options: supportOptions(mask, cfg.types, { conditions }) }, cfg.budget, cfg).combat;

describe("Execute, Soul Eater and synchronized revival", () => {
  it("applies each Low Life condition once, only to hits, and spends a socket", () => {
    const both = { selfLow: true, targetLow: true, legionActive: true };
    expect(executeFactor({}, both)).toBe(1);
    expect(executeFactor({ execute: true }, {})).toBe(1);
    const mask = gemMask("legion", "execute");
    const base = direct(wasp, mask, { legionActive: true }).boss;
    for (const low of [{ selfLow: true }, { targetLow: true }]) {
      expect(direct(wasp, mask, low).boss.damageRate).toBeCloseTo(base.damageRate * 1.3);
    }
    const active = direct(wasp, mask, both).boss;
    expect(active.damageRate).toBeCloseTo(base.damageRate * 1.69);
    expect(active.ignite).toBeCloseTo(base.ignite);
    expect(active.ignite).toBeGreaterThan(0);
    expect(direct(archer, mask, both).boss.persistent).toBeCloseTo(direct(archer, 0, {}).boss.persistent);
    expect(eligibleSupports(wasp)).not.toContain("execute");
    const conditions = { ...both, grenadeHits: 2, undying: true, extractionRate: 2 };
    const choice = bestSupports(guard, { ...cfg, options: { conditions } });
    expect(choice.tested).toBe(1);
    expect(choice.viability).toBe(gemMask("execute", "multishot", "tecrod", "legion", "impale"));
  });

  it("adds Soul Eater to speed only while Tecrod is active, with cap and decay", () => {
    const attack = { tags: ["Attack"] };
    const speed = (souls: number, undying = true) =>
      supportedSpeed(attack, supportOptions(gemMask("rapid", "tecrod"), 1, { conditions: { souls, undying } }));
    expect(speed(20, false)).toBeCloseTo(1.2);
    expect(speed(20)).toBeCloseTo(1.8);
    expect(speed(51)).toBeCloseTo(2.1);
    expect(supportedSpeed(attack, supportOptions(0, 1, { conditions: { souls: 20, undying: true } }))).toBe(1);
    expect(soulWindows(0, 10).average).toBe(0);
    expect(soulWindows(1, 1).times.get(1)).toBe(4.5);
    const windows = soulWindows(2, 10);
    expect(windows.peak).toBe(20);
    expect(windows.average).toBeCloseTo(13.1);
    expect([...windows.times.values()].reduce((a, b) => a + b)).toBe(20);
    expect(soulWindows(5, 20).peak).toBe(50);
  });

  it("shares the remaining timer, caps it and starts a new wave after expiry", () => {
    expect(revivalWaves([])).toEqual([]);
    expect(revivalWaves(Array(16).fill(20))).toEqual([{ count: 16, due: 28 }]);
    const waves = revivalWaves([6, 0, 2, 13, 21]);
    expect(waves[0].due).toBeCloseTo(10 + 8 / 3);
    expect(waves.slice(1)).toEqual([{ count: 1, due: 21 }, { count: 1, due: 29 }]);
    expect(cycleTiming(16, 20, 30).total).toBeCloseTo(1 / 0.104 + 20 + 8);
    expect(cycleTiming(1, 20, 0).total).toBeCloseTo(40.5);
    expect(cycleTiming(7, 75, 0).total).toBeCloseTo(68);
  });

  it("averages one fixed set's output before scoring and leaves a lone boss soul-free", () => {
    const zero = bestCycle(wasp, cfg, { ...defaultCycle, soulsPerSecond: 0 })!;
    const full = bestCycle(wasp, cfg)!;
    const assumed = bestCycle(wasp, cfg, { ...defaultCycle, lowAtZero: true })!;
    expect(full.suggested!.mask).toBe(suggestedCycleMask);
    expect(full.suggested!.output.clear).toBeGreaterThan(zero.suggested!.output.clear);
    expect(full.suggested!.output.boss).toBe(zero.suggested!.output.boss);
    expect(assumed.suggested!.output.boss).toBeGreaterThan(full.suggested!.output.boss);
    for (const result of [zero.suggested!, zero.viability, zero.clear, zero.boss]) {
      const { timing, mask } = result;
      expect(supportList(mask).length).toBeLessThanOrEqual(5);
      const phase = (selfLow: boolean, undying: boolean) => direct(wasp, mask, { legionActive: true, undying, selfLow });
      const before = phase(false, false), low = phase(true, false), atZero = phase(false, true);
      for (const key of ["clear", "boss"] as const) {
        const expected = (timing.healthy * before[key].output + timing.low * low[key].output
          + timing.undying * atZero[key].output) / timing.total;
        expect(result.output[key]).toBeCloseTo(expected, 8);
        const contact = (timing.healthy * before.legionContact![key] + timing.low * low.legionContact![key]
          + timing.undying * atZero.legionContact![key]) / (timing.total - timing.dead);
        expect(result.contact[key]).toBeCloseTo(contact, 8);
        expect(contact).toBeGreaterThan(0);
        expect(contact).toBeLessThanOrEqual(1);
      }
    }
    expect(bestCycle(wasp, { ...cfg, budget: 0 })).toBeUndefined();
    expect(bestCycle(wasp, { ...cfg, options: { hitsOnly: true } })).toBeUndefined();
  });
});
