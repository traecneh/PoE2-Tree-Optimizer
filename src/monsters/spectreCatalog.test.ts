import { describe, expect, it } from "vitest";
import { catalog, filterSpectres, movementLabel, parseSpirit, spiritCapacity, visibleEncounters, type SpectreFilters } from "./spectreCatalog";

const defaults: SpectreFilters = {
  query: "",
  availability: "all",
  role: "",
  movement: "",
  affordable: false,
  budget: 100,
  sort: "encounter",
};

describe("campaign spectre catalog", () => {
  it("uses whole free Spirit and handles costs just below or at a breakpoint", () => {
    expect(parseSpirit("0")).toBe(0);
    for (const invalid of ["", " ", "-1", "3.5", "NaN", "Infinity"]) {
      expect(parseSpirit(invalid)).toBeUndefined();
    }
    expect(spiritCapacity(49, 50)).toEqual({ copies: 0, forNext: 1 });
    expect(spiritCapacity(50, 50)).toEqual({ copies: 1, forNext: 50 });
    expect(spiritCapacity(149, 50)).toEqual({ copies: 2, forNext: 1 });
    expect(spiritCapacity(150, 50)).toEqual({ copies: 3, forNext: 50 });
  });

  it("keeps variants distinct and filters a named encounter by progression and budget", () => {
    const query = "vaal guard utzaal";
    expect(filterSpectres(catalog.entries, { ...defaults, query, availability: "act2" })).toEqual([]);
    const variants = filterSpectres(catalog.entries, { ...defaults, query, availability: "act3", sort: "spirit" })
      .filter(entry => entry.name === "Vaal Guard");
    expect(variants.map(entry => entry.spirit)).toEqual([50, 53, 53]);
    const affordable = filterSpectres(variants, { ...defaults, budget: 50, affordable: true });
    expect(affordable.map(entry => entry.id)).toEqual(["vaal-guard-grenade"]);
  });

  it("uses the strongest movement tag and the summoned variant's stats and cost", () => {
    const [impaler] = filterSpectres(catalog.entries, {
      ...defaults, query: "impaler very_fast", availability: "act2", role: "Melee", movement: "Very fast",
    });
    expect(movementLabel(impaler)).toBe("Very fast");
    expect(impaler).toMatchObject({ spirit: 67, life: 150, damage: 150, spectreId: expect.any(String) });
    expect(spiritCapacity(134, impaler.spirit).copies).toBe(2);
  });

  it("tracks each matched wild form once and calculates a cost for every summoned variant", () => {
    const variants = catalog.entries.map(entry => entry.spectreId ?? entry.monsterId);
    const wild = catalog.entries.flatMap(entry => [entry.monsterId, ...(entry.alternateMonsterIds ?? [])]);
    expect(new Set(variants).size).toBe(catalog.entries.length);
    expect(new Set(wild).size).toBe(wild.length);
    expect(wild).toHaveLength(catalog.coverage.sourceForms);
    expect(catalog.entries.every(entry => Number.isSafeInteger(entry.spirit) && entry.spirit > 0)).toBe(true);
  });

  it("filters interludes, maps and unknown locations independently from leveling", () => {
    const interludes = filterSpectres(catalog.entries, { ...defaults, query: "the galai gates", availability: "interludes" });
    expect(interludes.some(entry => entry.name === "Adorned Beetle")).toBe(true);
    expect(filterSpectres(catalog.entries, { ...defaults, query: "the galai gates", availability: "act4" })).toEqual([]);
    const [sniper] = filterSpectres(catalog.entries, { ...defaults, query: "searot sniper castaway", availability: "endgame" });
    expect(visibleEncounters(sniper, "endgame")).toContainEqual({ name: "Castaway", stage: "endgame" });
    const unknown = filterSpectres(catalog.entries, { ...defaults, availability: "unverified" });
    expect(unknown.length).toBeGreaterThan(0);
    expect(unknown.every(entry => !entry.encounters.length)).toBe(true);
  });
});
