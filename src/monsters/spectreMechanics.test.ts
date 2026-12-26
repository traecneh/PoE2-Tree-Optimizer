import { describe, expect, it } from "vitest";
import { catalog, type Spectre } from "./spectreCatalog";
import { addDelivery, effectOutput, type DamageDelivery, type SupportConditions } from "./spectreEffects";
import { persistentDamage } from "./spectreSkills";
import { bestSupports, eligibleSupports, supportCombinations, supportMerit, type SupportSearch } from "./spectreSupportSearch";
import { applySupportResult, presetSupports } from "./spectreSupportCache";
import { legionStats, supportKeys, supportList, supportOptions, supportedSpeed, type SupportKey } from "./spectreSupports";
import { scoreSpectre } from "./spectreViability";

const cfg: SupportSearch = { budget: 450, reservationEfficiency: 40, movementMode: "run", types: 1, options: {} };
const guard = catalog.entries.find(e => e.id === "vaal-guard-grenade")!;
const wasp = catalog.entries.find(e => e.name === "Gargantuan Wasp")!;
const archer = catalog.entries.find(e => e.id === "cultist-archer")!;
const mask = (...gems: SupportKey[]) => gems.reduce((n, gem) => n | (1 << supportKeys.indexOf(gem)), 0);
const rate = (entry: Spectre, conditions: SupportConditions, ...gems: SupportKey[]) =>
  scoreSpectre({ ...entry, options: supportOptions(mask(...gems), 1, { conditions }) }, 450, cfg).combat;

describe("timed damage and conditional support estimates", () => {
  it("reproduces resolved minute stats and keeps pure DoT separate from damage on hit", () => {
    const rain = archer.kit!.combatSkills.find(s => s.id === "AzmeriPictBowRainOfSpores")!;
    expect(persistentDamage(rain, 1)).toEqual([{ type: "chaos", perSecond: 259 / 60 }]);
    expect(persistentDamage(rain, 65)[0].perSecond).toBeCloseTo(96.97, 2);
    const single = { ...archer, kit: { ...archer.kit!, combatSkills: [rain] } };
    expect(rate(single, {}).boss.persistent).toBeGreaterThan(0);
    expect(rate(single, {}, "pure").boss.persistent).toBe(0);
    const caster = catalog.entries.find(e => e.name === "Undertaker")!;
    const { boss } = rate(caster, {}, "lightning", "chaos");
    expect(boss.persistent).toBeGreaterThan(0);
    expect(boss.damageRate + boss.shockRate + boss.contactsPerSecond).toBe(0);
    expect(scoreSpectre({ ...caster, options: {hitsOnly: true} }).combat.boss.output).toBe(0);
    expect(caster.kit!.combatSkills[0].persistent!.durationMs).toBe(1000);
    const pool: DamageDelivery = { damageRate: 0, shockRate: 0, weightedShockMagnitude: 0,
      persistent: { applications: 100, seconds: 200, power: 500 } };
    expect(effectOutput(pool, 1, 8).persistent).toBeLessThanOrEqual(5);
    expect(effectOutput(pool, 1, 1).persistent).toBeLessThan(effectOutput(pool, 1, 8).persistent);
  });

  it("requires external extraction, gives no Impale to applying hits and never chains the stored damage", () => {
    const noHelper = rate(wasp, {}, "impale");
    expect(noHelper.boss.impale).toBe(0);
    expect(noHelper.boss.output).toBe(rate(wasp, {}).boss.output);
    const slow = rate(wasp, { extractionRate: 2 }, "impale");
    const fast = rate(wasp, { extractionRate: 20 }, "impale");
    expect(slow.boss.impale).toBeGreaterThan(0);
    expect(slow.boss.impale).toBeLessThan(fast.boss.impale);
    expect(fast.boss.impale).toBeLessThanOrEqual(fast.boss.damageRate * 0.30);
    expect(fast.clear.output).toBe(noHelper.clear.output);
  });

  it("tests extra explosions only for an eligible Multishot blast on one boss", () => {
    const one = rate(guard, {}, "multishot");
    const two = rate(guard, { grenadeHits: 2 }, "multishot");
    const three = rate(guard, { grenadeHits: 3 }, "multishot");
    expect(two.boss.output).toBeGreaterThan(one.boss.output);
    expect(two.boss.output).toBeLessThan(three.boss.output);
    expect(three.clear.output).toBe(one.clear.output);
    expect(three.boss.output).toBe(rate(guard, {grenadeHits: 12}, "multishot").boss.output);
    expect(rate(guard, {grenadeHits: 3}).boss.output).toBe(rate(guard, {}).boss.output);
    expect(rate(archer, {grenadeHits: 3}, "multishot").boss.output).toBe(rate(archer, {}, "multishot").boss.output);
  });

  it("keeps self-burn separate from Ignite and gates Tecrod speed on the undying state", () => {
    expect(legionStats(wasp.life, 65).life).toBe(12564);
    expect(legionStats(wasp.life, 65).ignite).toBeCloseTo(251.28);
    expect(rate(wasp, {}, "legion").boss.ignite).toBe(0);
    const active = rate(wasp, {legionActive:true}, "legion");
    expect(active.boss.ignite).toBeGreaterThan(0);
    const single = scoreSpectre({ ...wasp, options: supportOptions(mask("legion"),1,{conditions:{legionActive:true}}) }, wasp.spirit);
    expect(active.boss.ignite).toBeCloseTo(single.combat.boss.ignite);
    const skill = { tags: ["Attack"] };
    expect(supportedSpeed(skill, supportOptions(mask("tecrod"),1))).toBe(1);
    expect(supportedSpeed(skill, supportOptions(mask("tecrod","rapid"),1,{ conditions: {undying:true} }))).toBeCloseTo(1.6);
  });

  it("limits Legion contact by movement, stance delay, switching groups and attack distance", () => {
    const melee = wasp.kit!.combatSkills[0];
    const setup = { ...wasp, movementSpeed: 32, evidence: { run: { speed: 56, transitionMs: 1000 } },
      kit: { ...wasp.kit!, combatSkills: [melee] } };
    const active = (e: Spectre) => rate(e, { legionActive: true }, "legion");
    const base = active({ ...setup, movementMode: "base" });
    const fast = active({ ...setup, movementMode: "run" });
    const instant = active({ ...setup, movementSpeed: 56 });
    expect(rate(setup, {}).legionContact).toBeUndefined();
    expect(base.legionContact!.clear).toBeLessThan(base.legionContact!.boss);
    expect(fast.legionContact!.clear).toBeGreaterThan(base.legionContact!.clear);
    expect(fast.legionContact!.clear).toBeCloseTo(instant.legionContact!.clear * 4 / 5);
    expect(fast.legionContact!.boss).toBeCloseTo(instant.legionContact!.boss * 7 / 8);
    const [small, dense, screen] = base.clear.packs;
    expect(small.legion).toBeCloseTo(dense.legion!);
    expect(screen.legion).toBeLessThan(dense.legion!);
    const atRange = (tags: string[]) => active({ ...setup, movementMode: "base",
      kit: { ...setup.kit, combatSkills: [{ ...melee, tags, extraReachDecimetres: 30 }] } });
    expect(atRange(["Attack","Melee"]).boss.legion).toBeCloseTo(base.boss.legion! / 2);
    const shot = atRange(["Attack","Projectile"]);
    expect(shot.boss.legion).toBeCloseTo(base.boss.legion! / 10);
    expect(shot.clear.packs[0].legion).toBeCloseTo(small.legion! / 4);
    expect(shot.clear.packs[2].legion).toBeCloseTo(screen.legion! / 10);
  });

  it("weights Legion by time in each action and never stacks simultaneous Ignites", () => {
    const total: DamageDelivery = { damageRate: 0, shockRate: 0, weightedShockMagnitude: 0 };
    const close = { ...total, legion: 8 }, ranged = { ...total, legion: 1 };
    addDelivery(total, ranged, 0.75, 0.75);
    addDelivery(total, close, 1, 0.25);
    expect(total.legion).toBe(2.75);
    addDelivery(total, ranged);
    expect(total.legion).toBe(2.75);
    expect(effectOutput(total, 1, 8).ignite).toBe(2.75);
  });

  it("pins scenario gems in five actual sockets and matches direct scoring without changing the default cache", () => {
    const conditions = { grenadeHits: 2, legionActive: true, undying: true, extractionRate: 2 };
    const config = { ...cfg, options: {conditions} };
    const result = bestSupports(guard, config);
    expect(presetSupports(guard, config)).toBeUndefined();
    expect(eligibleSupports(guard)).not.toContain("impale");
    expect(result.tested).toBeGreaterThan(0);
    const required = mask("legion","tecrod","impale","multishot");
    const goals = ["clear","boss","viability"] as const;
    const max = {clear: 0, boss: 0, viability: 0};
    supportCombinations(eligibleSupports({ ...guard, options: config.options }), candidate => {
      if ((candidate & required) !== required) return;
      const v = scoreSpectre({ ...guard, options: supportOptions(candidate,1,config.options) },450,config);
      for (const g of goals) max[g] = Math.max(max[g], supportMerit(v,g));
    });
    for (const g of goals) {
      expect(result[g] & required).toBe(required);
      expect(supportList(result[g]).length).toBeLessThanOrEqual(5);
      expect(supportMerit(applySupportResult(guard,config,result,g).viability,g)).toBeCloseTo(max[g],9);
    }
  });
});
