import { describe, expect, it } from "vitest";
import { catalog, defaultSpectreVisibility, isSpectreVisible, type Spectre } from "./spectreCatalog";
import { scoreSpectre } from "./spectreViability";
import { bossingScoreRange } from "./spectreBossingRange";
import { scoreLineup } from "./spectreLineups";
import { scoreConfidence } from "./ScoringEvidence";
import type { MovementMode } from "./spectreEvidence";

function example(name: string, movementMode: MovementMode = "base") {
  const entry = { ...catalog.entries.find(e => e.name === name)!, movementMode };
  return { ...entry, viability: scoreSpectre(entry, 450, { reservationEfficiency: 40 }) };
}

describe("Spectre evidence for 1.0.1", () => {
  it("keeps every score and boss tooltip finite and distinguishes missing attacks from estimates", () => {
    const basis: Record<string, number> = {};
    for (const e of catalog.entries) {
      const kind = e.viability.basis;
      basis[kind] = (basis[kind] ?? 0) + 1;
      if (isSpectreVisible(e, defaultSpectreVisibility)) expect(kind).toBe("Extracted skill model");
      if (kind !== "Extracted skill model") expect(scoreConfidence(e).level).toBe("Low");
      for (const movementMode of ["base", "run", "walk"] as const) {
        if (movementMode !== "base" && !e.evidence?.[movementMode]) continue;
        const candidate = { ...e, movementMode };
        const viability = scoreSpectre(candidate, 450, { reservationEfficiency: 40 });
        const { clear, boss } = viability.combat;
        const range = bossingScoreRange({ ...candidate, viability });
        if (![clear.score, boss.score, viability.score, range.min, range.max].every(n => Number.isInteger(n) && n>=0 && n<=100)
          || range.min > boss.score || range.max < boss.score || viability.score !== Math.round((clear.score + boss.score)/2)) {
          throw new Error(e.id + " invalid score or range " + movementMode);
        }
      }
    }
    expect(basis).toEqual({ "Extracted skill model": 1084, "Base damage estimate": 20, "No supported hit": 10 });
    const wait = example("Constructed Monkey");
    expect(wait.viability.combat.clear.output).toBe(0);
    expect(wait.viability.combat.boss.output).toBe(0);
  });

  it("uses explicit action lengths and preserves the distinction between a cast and an unflagged clip", () => {
    const axeman = example("Blood-fevered Axeman");
    expect(axeman.kit?.combatSkills.find(s => s.id === "MPSBloodfeverBloodPustule")?.animationCastMs).toBe(2666);
    const overseer = example("Twilight Overseer");
    expect(overseer.viability.combat.boss.interval).toBe(1);
    expect(overseer.viability.combat.clear.interval).toBe(2.4);
    expect(overseer.kit?.combatSkills.find(s => s.name === "Staff Blast")?.evidence?.otherClip).toBe(2400);
    const dread = example("Dread Abomination");
    for (const pack of dread.viability.combat.clear.packs) {
      expect(pack.interval).toBe(1.733);
      expect(pack.packTargets).toBeCloseTo(pack.targets * (1 - (1 - 1 / pack.targets) * (1 - .5 / pack.targets) ** 7));
    }
    const ideal = scoreSpectre({ ...dread, options: { idealClear: true } }, 450, { reservationEfficiency: 40 });
    for (const pack of ideal.combat.clear.packs) {
      expect(pack.interval).toBe(1);
      expect(pack.packTargets).toBeCloseTo(pack.targets * (1 - (1 - 1 / pack.targets) ** 8));
    }
    expect(dread.viability.combat.boss.contactsPerSecond).toBeCloseTo(dread.viability.copies * dread.viability.combat.boss.attackUptime);
  });

  it("shares stance assumptions with lineups and spends time switching only once", () => {
    const base = example("Azak Brute");
    const run = example("Azak Brute", "run");
    expect(run.evidence?.run).toEqual({ speed: 53.1, transitionMs: 1600 });
    const instant = scoreSpectre({ ...base, movementSpeed: 53.1 }, 450, { reservationEfficiency: 40 });
    expect(run.viability.score).toBeGreaterThan(base.viability.score);
    expect(run.viability.combat.clear.output).toBeCloseTo(instant.combat.clear.output * (1 - 1.6 / 5));
    expect(example("Dread Abomination", "walk").viability.score).toBeLessThan(example("Dread Abomination").viability.score);
    const group = scoreLineup([{ spectre: run, copies: run.viability.copies }]);
    for (const mode of ["clear","boss"] as const) expect(group[mode].output).toBeCloseTo(run.viability.combat[mode].output, 8);
  });

  it("avoids granting three unconfirmed boss hits to Riptide while showing the alternative", () => {
    const entry = example("Riptide");
    const { clear, boss } = entry.viability.combat;
    expect(clear).toMatchObject({ skill: "Cold combo", interval: 1.8, combo: true });
    expect(boss).toMatchObject({ skill: "Basic Attack", interval: 1.333 });
    const range = bossingScoreRange(entry);
    expect(range.max).toBeGreaterThan(boss.score);
    expect(range.scenarios.some(s => s.unverified && s.score === range.max)).toBe(true);
  });

  it("maps inferred bursts to the parent clock and never promotes their secondary damage to separate casts", () => {
    for (const [e, interval] of [[example("Porcupine Crab"),1.666],[example("Crawler Sentinel"),4]] as const) {
      expect(scoreConfidence(e).level).toBe("Low");
      expect(e.viability.combat.boss.interval).toBe(interval);
      expect(e.viability.combat.boss.contactsPerSecond).toBeCloseTo(
        e.viability.copies * e.viability.combat.boss.attackUptime / interval);
      expect(e.viability.combat.clear.packTargets).toBeGreaterThan(1);
    }
  });

  it("only credits supported radius and extra melee reach and never multiplies boss hits by area", () => {
    const source = example("Twilight Overseer");
    function rate(radius: number, extra: number) {
      const e: Spectre = { ...source, movementSpeed: 22, kit: { skills: [], combatSkills: [{
        id: "slam", tags: ["Attack", "Melee", "Area"], attackHit: true, attackMs: 1000,
        areaRadiusDecimetres: radius, extraReachDecimetres: extra,
      }] } };
      return scoreSpectre(e, e.spirit).combat;
    }
    const one = rate(0,0), splash = rate(20,0);
    expect(one.clear.packTargets).toBe(1);
    expect(splash.clear.packTargets).toBeGreaterThan(1);
    expect(splash.boss.output).toBe(one.boss.output);
    expect(rate(0,15).clear.attackUptime).toBeGreaterThan(one.clear.attackUptime);
    expect(rate(0,100).clear.attackUptime).toBe(rate(0,20).clear.attackUptime);
  });
});
