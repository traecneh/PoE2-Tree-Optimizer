import { describe, expect, it } from "vitest";
import { catalog } from "./spectreCatalog";
import { compareLineups, findBestLineups, lineupSpirit, scoreLineup } from "./spectreLineups";
import { reservationEfficiencyPreset } from "./spectreSpirit";
import { scoreSpectre } from "./spectreViability";

const spark = catalog.entries.find(e => e.name === "Chaos Zealot" && e.variant === "Spark")!;
const fiery = catalog.entries.find(e => e.name === "Fiery Zealot" && e.variant === "Vaal Zealot Spear Fire Bloodied")!;
const lightning = catalog.entries.find(e => e.name === "Lightning Wraith")!;
const frost = catalog.entries.find(e => e.name === "Frost Wraith" && e.variant === "Wraith Spooky Cold Sanctum Trial Time")!;

describe("mixed Spectre lineups", () => {
  it("matches the existing five-Spark model and applies the mixed lineup's Shock to all boss damage", () => {
    const baseline = scoreLineup([{ spectre: spark, copies: 5 }]);
    const solo = scoreSpectre(spark, 5 * spark.spirit).combat;
    expect(baseline.clear.output).toBe(solo.clear.output);
    expect(baseline.boss.output).toBe(solo.boss.output);
    const fireOnly = scoreLineup([{ spectre: fiery, copies: 4 }]);
    const lightningOnly = scoreLineup([{ spectre: lightning, copies: 1 }]);
    const mix = scoreLineup([{ spectre: fiery, copies: 4 }, { spectre: lightning, copies: 1 }]);
    expect(mix.boss.shockUptime).toBe(lightningOnly.boss.shockUptime);
    expect(mix.boss.output).toBeCloseTo(
      fireOnly.boss.output * (1 + lightningOnly.boss.shockBonus) + lightningOnly.boss.output,
    );
  });

  it("credits separate variants for their overlapping pack coverage and finds affordable mixes per mode", () => {
    const baseline = scoreLineup([{ spectre: spark, copies: 5 }]);
    const trialMix = scoreLineup([{ spectre: spark, copies: 4 }, { spectre: frost, copies: 1 }]);
    expect(trialMix.clear.output).toBeLessThan(baseline.clear.output);
    const candidates = [spark, fiery, lightning, frost];
    const at300 = compareLineups(candidates, 300);
    expect(at300.complete).toBe(true);
    expect(at300.mixed.clear?.members.map(({ spectre, copies }) => [spectre.id, copies]))
      .toEqual([[spark.id, 1], [lightning.id, 4]]);
    expect(at300.mixed.clear!.output.clear.output).toBeGreaterThan(
      scoreLineup([{ spectre: spark, copies: 3 }, { spectre: fiery, copies: 3 }, { spectre: lightning, copies: 1 }]).clear.output);
    const ideal = compareLineups(candidates.map(e => ({ ...e, options: { idealClear: true } })), 300);
    expect(ideal.mixed.clear?.members.map(({ spectre, copies }) => [spectre.id, copies]))
      .toEqual([[spark.id, 6], [lightning.id, 1]]);
    expect(at300.mixed.boss?.members.map(({ spectre, copies }) => [spectre.id, copies]))
      .toEqual([[fiery.id, 6], [lightning.id, 1]]);
    const at290 = compareLineups(candidates, 290);
    expect(lineupSpirit(at290.mixed.boss!.members)).toBeLessThanOrEqual(290);
    expect(at290.mixed.boss?.output.boss.output).toBeLessThan(at300.mixed.boss!.output.boss.output);
    expect(compareLineups(candidates, 55).mixed).toEqual({});
    expect(compareLineups(candidates, 0)).toMatchObject({ best: {}, mixed: {}, checked: 0 });
  });

  it("rounds reservation per copy before spending Spirit and uses it for all lineup suggestions", () => {
    const efficiency = reservationEfficiencyPreset;
    const sixteenSparks = [{ spectre: spark, copies: 16 }];
    expect(lineupSpirit(sixteenSparks)).toBe(624);
    expect(lineupSpirit(sixteenSparks, efficiency)).toBe(448);
    expect(compareLineups([spark], 447, efficiency).best.boss?.members[0].copies).toBe(15);
    expect(compareLineups([spark], 450, efficiency).best.boss?.members[0].copies).toBe(16);
    expect(compareLineups([spark, lightning], 74).mixed).toEqual({});
    const result = compareLineups([spark, lightning], 74, efficiency);
    for (const suggestion of Object.values(result.mixed)) {
      expect(suggestion.members.map(({ copies }) => copies)).toEqual([1, 1]);
      expect(suggestion.spirit).toBe(lineupSpirit(suggestion.members, efficiency));
      expect(suggestion.spirit).toBe(74);
    }
    expect(result.mixed.boss).toBeDefined();
  });

  it("finds Clear, Bossing, and balanced Overall mixes from the supplied catalog without a draft", () => {
    const wasp = catalog.entries.find(e => e.id === "bloodthief-wasp")!;
    const iron = catalog.entries.find(e => e.name === "Iron Thaumaturgist" && e.variant === "Corrupted Elite Guard")!;
    const result = findBestLineups([spark, fiery, wasp, iron], 450, reservationEfficiencyPreset);
    expect(result.eligible).toBe(4);
    expect(result.pairLimited).toBe(false);
    const expected = [
      [result.mixed.clear!, [spark.id, fiery.id], 448],
      [result.mixed.boss!, [spark.id, fiery.id], 448],
    ] as const;
    for (const [lineup, ids, spirit] of expected) {
      expect(lineup.members.map(({ spectre }) => spectre.id).sort()).toEqual([...ids].sort());
      expect(lineup.spirit).toBe(spirit);
      expect(lineupSpirit(lineup.members, reservationEfficiencyPreset)).toBe(spirit);
      expect(lineup.output).toEqual(scoreLineup(lineup.members));
    }
    const overall = result.overall!;
    const bestClear = result.mixed.clear!.output.clear.output;
    const bestBoss = result.mixed.boss!.output.boss.output;
    expect(overall.lineup.spirit).toBe(448);
    expect(overall.lineup.members.map(m => [m.spectre.id, m.copies])).toEqual([[spark.id, 8], [fiery.id, 8]]);
    expect(overall.clearShare).toBeCloseTo(overall.lineup.output.clear.output / bestClear);
    expect(overall.bossShare).toBeCloseTo(overall.lineup.output.boss.output / bestBoss);
    expect(Math.min(overall.clearShare!, overall.bossShare!)).toBeGreaterThan(Math.max(
      result.mixed.clear!.output.boss.output / bestBoss,
      result.mixed.boss!.output.clear.output / bestClear,
    ));
  });

  it("uses the budget and efficiency to decide whether a filtered pool can make a mix", () => {
    const candidates = [spark, lightning];
    expect(findBestLineups(candidates, 74).mixed).toEqual({});
    expect(findBestLineups(candidates, 73, reservationEfficiencyPreset).mixed).toEqual({});
    const adjusted = findBestLineups(candidates, 74, reservationEfficiencyPreset);
    expect(adjusted.mixed.boss?.spirit).toBe(74);
    const oneCandidate = findBestLineups([lightning], 46, reservationEfficiencyPreset);
    expect(oneCandidate.mixed).toEqual({});
    expect(oneCandidate.solo.clear?.members).toEqual([{ spectre: lightning, copies: 1 }]);
    expect(oneCandidate.overall).toEqual({ lineup: oneCandidate.solo.clear, clearShare: 1, bossShare: 1 });
    expect(findBestLineups(candidates, 1, reservationEfficiencyPreset)).toMatchObject({
      eligible: 0, solo: {}, mixed: {}, overall: undefined,
    });
  });

  it("handles a filter with only detonation Spectres and no modeled Bossing output", () => {
    const mine = catalog.entries.find(e => e.name === "Skitter Mine")!;
    const result = findBestLineups([mine], mine.spirit);
    expect(result.overall).toMatchObject({ clearShare: 1, bossShare: undefined });
    expect(result.overall?.lineup.output.boss.output).toBe(0);
  });
});
