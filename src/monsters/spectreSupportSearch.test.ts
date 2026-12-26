import { describe, expect, it } from "vitest";
import { catalog } from "./spectreCatalog";
import { scoreSpectre } from "./spectreViability";
import { applySupportResult, presetSupports } from "./spectreSupportCache";
import { bestSupports, eligibleSupports, supportCombinations, supportMerit, type SupportSearch } from "./spectreSupportSearch";
import { rageRamp, supportKeys, supportList, supportOptions, supportPool, supportedHit } from "./spectreSupports";

const cfg: SupportSearch = { budget: 450, reservationEfficiency: 40, movementMode: "run", types: 1, options: {} };
const spark = catalog.entries.find(e => e.name === "Chaos Zealot" && e.variant === "Spark")!;
const wasp = catalog.entries.find(e => e.name === "Gargantuan Wasp")!;
const goals = ["viability", "clear", "boss"] as const;

describe("Supported Potential", () => {
  it("checks the empty setup and all slot counts without stacking support families", () => {
    const counts = [0, 0, 0, 0, 0, 0];
    supportCombinations(supportKeys, (mask, count) => {
      const picked = supportList(mask);
      if (new Set(picked.map(k => supportPool[k][1])).size !== count || count > 5) throw Error(picked.join());
      counts[count]++;
    });
    expect(counts.slice(0, 2)).toEqual([1, supportKeys.length]);
    expect(counts.every(Boolean)).toBe(true);
    expect(eligibleSupports(wasp)).not.toContain("wildshards");
    expect(eligibleSupports(spark)).toContain("wildshards");
  });

  it("applies gains independently after skill conversion, including the physical maximum and lost elements", () => {
    const hit = { total: 100, totalMax: 120, physical: 80, physicalMax: 96, lightning: 0, fire: 20, chaos: 0 };
    const gained = supportedHit(hit, true, { uul: true, chaos: true, heft: true }, 1);
    expect(gained.chaos).toBeCloseTo(52);
    expect(gained.physical).toBeCloseTo(94.4);
    const physical = supportedHit(hit, true, { pure: true, heavy: true }, 1);
    expect(physical.total).toBeCloseTo(80 * 1.3 * 1.35);
    expect(physical.fire).toBe(0);
    expect(supportedHit(hit, true, { frenzy2: true, muster: true }, 1).total).toBeCloseTo(144.45);
    expect(supportedHit(hit, true, { frenzy2: true, muster: true }, 3).total).toBeCloseTo(163.35);
    expect(rageRamp(1, 1).damage).toBe(1);
    expect(rageRamp(Infinity, 1).damage).toBeCloseTo(1.3);
    expect(rageRamp(8, 1).damage).toBeLessThan(1.3);
  });

  it("rejects stale settings and never adds manual support effects to optimized sets", () => {
    expect(presetSupports(spark, { ...cfg, types: 3 })).toBeUndefined();
    expect(presetSupports(spark, { ...cfg, movementMode: "base" })).toBeUndefined();
    expect(presetSupports(spark, { ...cfg, options: { idealClear: true } })).toBeUndefined();
    expect(presetSupports(spark, { ...cfg, budget: 200 })).toBeUndefined();
    expect(supportOptions(0, 1, { multishot: true, splash: true, hitsOnly: true })).toMatchObject({ hitsOnly: true, gems: {} });
    expect(supportOptions(0, 1, { multishot: true }).multishot).toBeUndefined();
    expect(bestSupports(wasp, { ...cfg, budget: 0 }).tested).toBe(0);
  });

  it("finds the same optimum as direct scoring for every eligible combination on a melee attack", () => {
    const target = catalog.entries.find(e => e.name === "Serrated Vermin")!;
    const alt = { ...cfg, types: 4, budget: 320, options: { hitsOnly: true } };
    const result = bestSupports(target, alt);
    const max = { viability: 0, clear: 0, boss: 0 };
    supportCombinations(eligibleSupports(target), mask => {
      const test = scoreSpectre({ ...target, options: supportOptions(mask, alt.types, alt.options) }, alt.budget, alt);
      for (const goal of goals) max[goal] = Math.max(max[goal], supportMerit(test, goal));
    });
    for (const goal of goals) {
      const selected = applySupportResult(target, alt, result, goal);
      expect(supportMerit(selected.viability, goal)).toBeCloseTo(max[goal], 9);
    }
  }, 30000);

  it("replays the generated presets on every variant, including estimates and unavailable hits", () => {
    let scored = 0;
    for (const e of catalog.entries) {
      const plan = presetSupports(e, cfg);
      if (!plan) throw Error("Missing preset for " + e.id);
      if (plan.tested) scored++;
      const base = scoreSpectre(e, cfg.budget, cfg);
      for (const goal of goals) {
        const selected = applySupportResult(e, cfg, plan, goal);
        const merit = supportMerit(selected.viability, goal);
        if (!Number.isFinite(merit) || merit + 1e-8 < supportMerit(base, goal)
          || selected.viability.copies !== base.copies || supportList(plan[goal]).length > 5) throw Error(e.id + " " + goal);
      }
    }
    expect(scored).toBe(catalog.entries.filter(e => e.viability.basis !== "No supported hit").length);
  }, 30000);

  it("reproduces cached winners on demand, including mixed projectile / melee skills", () => {
    for (const target of [spark, wasp]) {
      const result = bestSupports(target, cfg);
      expect(presetSupports(target, cfg)).toEqual(result);
      expect(result.tested).toBeGreaterThan(1000);
    }
    const result = bestSupports(spark, cfg);
    const recommended = applySupportResult(spark, cfg, result, "viability");
    expect(recommended.viability.copies).toBe(16);
    expect(recommended.viability.score).toBeGreaterThan(scoreSpectre(spark, cfg.budget, cfg).score);
    expect(supportList(result.viability)).toContain("esh");
    expect(supportList(result.viability)).not.toContain("uul");
  }, 30000);
});
