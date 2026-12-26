import { describe, expect, it } from "vitest";
import { catalog, defaultSpectreVisibility, filterSpectres, movementLabel, parseSpirit, spiritCapacity, visibleEncounters, type SpectreFilters } from "./spectreCatalog";
import { ailmentThresholdAt, parseSpectreLevel, shockRules, skillHitRanges } from "./spectreSkills";
import { clearWindowSeconds, defaultSpiritBudget, lineupGroupDelivery, movementScenario, scoreSpectre, viabilityLevel } from "./spectreViability";
import { reservationEfficiencyPreset, spectreSpiritCost } from "./spectreSpirit";
import { bossingScoreRange } from "./spectreBossingRange";

const defaults: SpectreFilters = {
  query: "",
  availability: "all",
  role: "",
  movement: "",
  skillType: "",
  affordable: false,
  ...defaultSpectreVisibility,
  hideSlower: false,
  budget: defaultSpiritBudget,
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
    expect(variants.map(entry => entry.spirit)).toEqual([32, 37, 37]);
    const affordable = filterSpectres(variants, { ...defaults, budget: 32, affordable: true });
    expect(affordable.map(entry => entry.id)).toEqual(["vaal-guard-grenade"]);
  });

  it("uses the strongest movement tag and the summoned variant's stats and cost", () => {
    const [impaler] = filterSpectres(catalog.entries, {
      ...defaults, query: "impaler very_fast", availability: "act2", role: "Melee", movement: "Very fast",
    });
    expect(movementLabel(impaler)).toBe("Very fast");
    expect(impaler).toMatchObject({ spirit: 58, life: 150, damage: 150, spectreId: expect.any(String) });
    expect(spiritCapacity(116, impaler.spirit).copies).toBe(2);
  });

  it("finds Spark on the exact Zealot summons without treating their melee variants as projectile spellcasters", () => {
    const spark = filterSpectres(catalog.entries, { ...defaults, query: "zealot spark", skillType: "projectileSpell", hideUnverified: false });
    const chaos = spark.find(entry => entry.name === "Chaos Zealot");
    const powered = spark.find(entry => entry.name === "Powered Zealot" && entry.variant === "Spark");
    expect(chaos).toMatchObject({
      spirit: 39, variant: "Spark", encounters: [expect.objectContaining({ name: "Trial of Chaos" })],
      kit: { additionalProjectilesAllowed: true, skills: expect.arrayContaining([
        expect.objectContaining({ name: "Spark", castMs: 1200, durationMs: 2000 }),
        expect.objectContaining({ name: "Spark Nova", extraProjectiles: 4 }),
      ]) },
    });
    expect(powered?.kit?.skills).toEqual(chaos?.kit?.skills);
    expect(spark.every(entry => !entry.variant?.includes("Knifestick") && !entry.variant?.includes("Daggers"))).toBe(true);
    expect(filterSpectres(catalog.entries, { ...defaults, query: "zealot spark", skillType: "projectileAttack" })).toEqual([]);
  });

  it("exposes grenade scaling, situational utility and the distinct melee kit data", () => {
    const [grenadier] = filterSpectres(catalog.entries, {
      ...defaults, query: "vaal guard elemental exposure utzaal", skillType: "projectileAttack", budget: 50, affordable: true,
    });
    expect(grenadier.kit?.skills[0]).toMatchObject({ name: "Explosive Grenade", attackDamagePercent: 440, cooldownMs: 2000 });
    expect(grenadier.kit?.skills.find(skill => skill.name === "Oil Grenade")).toMatchObject({ oilExposurePercent: 10 });
    expect(grenadier.kit?.skills.filter(skill => skill.onDeath)).toHaveLength(2);
    const [wasp] = filterSpectres(catalog.entries, { ...defaults, query: "gargantuan wasp life leech", skillType: "melee" });
    expect(wasp.kit?.physicalAttackLifeLeechPercent).toBe(125);
    const [blood] = filterSpectres(catalog.entries, { ...defaults, query: "blood elemental corrupted blood" });
    expect(blood.kit?.skills.find(skill => skill.name === "Blood Projectile")).toMatchObject({ corruptedBloodDamagePercent: 100 });
    expect(catalog.entries.every(entry => entry.kit)).toBe(true);
  });

  it("resolves the three Zealot spells at the chosen level and preserves the separate blast cooldown", () => {
    const zealot = catalog.entries.find(entry => entry.name === "Chaos Zealot" && entry.variant === "Spark")!;
    const skills = zealot.kit!.skills;
    const spark = skills.find(skill => skill.name === "Spark")!;
    const nova = skills.find(skill => skill.name === "Spark Nova")!;
    const blast = skills.find(skill => skill.name === "Lightning Blast")!;
    const blastAction = skills.find(skill => skill.name === "Lightning Blast (related action)")!;

    // Level 65 spell inputs reproduce the values in the Powered Zealot game-data reference.
    for (const [skill, low, high] of [[spark, 124.4, 373.1], [nova, 130.9, 392.7], [blast, 174.5, 523.6]] as const) {
      const [hit] = skillHitRanges(skill, zealot.damage, 65);
      expect(hit.type).toBe("lightning");
      expect(hit.min).toBeCloseTo(low, 1);
      expect(hit.max).toBeCloseTo(high, 1);
      expect(skillHitRanges(skill, zealot.damage, 80)[0].min).toBeGreaterThan(hit.min);
    }
    expect(blast.cooldownMs).toBeUndefined();
    expect(blastAction.cooldownMs).toBe(10_500);
    expect(skillHitRanges(blastAction, zealot.damage, 65)).toEqual([]);
  });

  it("uses summoned attack damage and splits converted damage into elemental components", () => {
    const grenade = catalog.entries.find(entry => entry.id === "vaal-guard-grenade")!;
    const skills = grenade.kit!.skills;
    const damage = skillHitRanges(skills[0], grenade.damage, 65);
    expect(damage.map(hit => hit.type)).toEqual(["physical", "fire"]);
    expect(damage[0].min).toBeCloseTo(2334.3, 1);
    expect(damage[1].max).toBeCloseTo(875.4, 1);
    expect(skillHitRanges(skills.find(skill => skill.name === "Oil Grenade")!, grenade.damage, 65)).toEqual([]);
    expect(skillHitRanges(skills[0], grenade.damage, undefined)).toEqual([]);
    expect(parseSpectreLevel("65")).toBe(65);
    for (const invalid of ["", "0", "65.5", "101"]) expect(parseSpectreLevel(invalid)).toBeUndefined();
  });

  it("scores and sorts variants with encounters by Viability, Clear and Bossing with Spirit filtering", () => {
    expect(defaultSpiritBudget).toBe(450);
    const chaos = catalog.entries.find(entry => entry.name === "Chaos Zealot" && entry.variant === "Spark")!;
    const powered = catalog.entries.find(entry => entry.name === "Powered Zealot" && entry.variant === "Spark")!;
    expect(chaos.viability).toEqual(powered.viability);
    for (const sort of ["viability", "clear", "boss"] as const) {
      const results = filterSpectres(catalog.entries, { ...defaults, sort });
      expect(results).toHaveLength(catalog.entries.filter(entry => entry.encounters.length > 0 && !entry.captureUnverified).length);
      const scores = results.map(entry => sort === "viability" ? entry.viability.score : entry.viability.combat[sort].score);
      expect(scores.every(score => Number.isInteger(score) && score >= 0 && score <= 100)).toBe(true);
      expect(scores).toEqual([...scores].sort((a, b) => b - a));
      const affordable = filterSpectres(catalog.entries, { ...defaults, sort, budget: 50, affordable: true });
      expect(affordable.length).toBeGreaterThan(10);
      expect(affordable.every(entry => entry.spirit <= 50)).toBe(true);
      expect(affordable.some(entry => entry.id === "vaal-guard-grenade")).toBe(true);
    }
  });

  it("scales lineup hit volume at Spirit breakpoints and applies one shared Shock", () => {
    const chaos = catalog.entries.find(entry => entry.name === "Chaos Zealot" && entry.variant === "Spark")!;
    const kit = chaos.kit!;
    const sparkOnly = { ...chaos, kit: {
      ...kit, combatSkills: kit.combatSkills.filter(skill => skill.id === "VaalZealotLightningSpark"),
    } };
    const blastOnly = { ...chaos, kit: {
      ...kit, combatSkills: kit.combatSkills.filter(skill =>
        skill.id === "GTVaalZealotSpearLightningBlast" || skill.id === "GSVaalZealotLightningBlast"),
    } };
    const spark = scoreSpectre(sparkOnly, chaos.spirit).combat.boss;
    const blast = scoreSpectre(blastOnly, chaos.spirit).combat.boss;
    const empty = scoreSpectre(chaos, chaos.spirit - 1);
    const single = scoreSpectre(chaos, chaos.spirit);
    const pair = scoreSpectre(chaos, 2 * chaos.spirit);
    const lineup = scoreSpectre(chaos, 5 * chaos.spirit);
    expect([empty.copies, single.copies, pair.copies, lineup.copies, scoreSpectre(chaos, 6 * chaos.spirit - 1).copies]).toEqual([0, 1, 2, 5, 5]);
    expect(ailmentThresholdAt(viabilityLevel)).toBe(9649);
    expect(empty.score).toBe(0);
    expect(empty.combat.boss.shockBonus).toBe(0);
    expect(sparkOnly.kit.combatSkills[0]).toMatchObject({ cooldownMs: 200, castMs: 1200 });
    expect(spark).toMatchObject({ skill: "Spark", interval: 1.2 });
    expect(spark.contactsPerSecond).toBeCloseTo(spark.attackUptime / spark.interval);
    const [sparkLightning] = skillHitRanges(sparkOnly.kit.combatSkills[0], chaos.damage, viabilityLevel);
    const sparkHit = (sparkLightning.min + sparkLightning.max) / 2;
    const shockDamageRatio = 1.25 * sparkHit / ailmentThresholdAt(viabilityLevel);
    const shockChance = shockRules.chanceScale * shockDamageRatio ** shockRules.chanceExponent * 2.5;
    expect(spark.shockRate / spark.contactsPerSecond).toBeCloseTo(shockChance, 8);
    expect(spark.weightedShockMagnitude / spark.shockRate).toBeCloseTo(shockRules.baseMagnitude);
    expect(blast.actionShare).toBeCloseTo(1.2 / blast.interval);
    expect(single.combat.boss).toMatchObject({ skill: "Spark", openingSkill: "Lightning Blast", interval: 1.2 });
    expect(single.combat.boss.contactsPerSecond).toBeCloseTo(
      spark.contactsPerSecond * (1 - blast.actionShare) + blast.contactsPerSecond,
    );
    expect(lineup.combat.boss.contactsPerSecond).toBeCloseTo(5 * single.combat.boss.contactsPerSecond);
    expect(lineup.combat.boss.shockUptime).toBeGreaterThan(pair.combat.boss.shockUptime);
    expect(pair.combat.boss.shockUptime).toBeGreaterThan(single.combat.boss.shockUptime);
    expect(lineup.combat.boss.shockBonus).toBeCloseTo(lineup.combat.boss.shockUptime * shockRules.baseMagnitude);
    expect(lineup.combat.clear.contactsPerSecond).toBeLessThan(5 * single.combat.clear.contactsPerSecond);
    expect(lineup.combat.clear).toMatchObject({
      skill: "Spark", openingSkill: "Spark Nova", packTargets: 1,
      footprintNote: "One Spark Nova per pack · selection rate unverified",
    });
    for (const phases of lineupGroupDelivery(chaos, lineup.copies).packs) {
      expect(phases[1].share).toBeCloseTo(1.2 / clearWindowSeconds);
    }
  });

  it("applies the inherent damage bonus once to extracted attacks and base estimates", () => {
    const template = catalog.entries[0];
    const spectre = { ...template, damage: 100, kit: undefined };
    const attackOnly = { ...spectre, kit: {
      skills: [], combatSkills: [{ id: "basic", tags: ["Attack"], attackHit: true }],
    } };
    for (const input of [spectre, attackOnly]) {
      const { combat } = scoreSpectre(input, spectre.spirit);
      expect(combat.clear.output / combat.clear.contactsPerSecond).toBeCloseTo(1.25, 8);
      expect(combat.boss.output / combat.boss.contactsPerSecond).toBeCloseTo(1.25, 8);
    }
  });

  it("credits pierce across a pack without counting terrain bounces or extra boss hits", () => {
    const wraith = catalog.entries.find(entry => entry.name === "Lightning Wraith")!;
    const [lightning] = wraith.kit!.combatSkills;
    expect(lightning).toMatchObject({ projectileAlwaysPierces: true, projectileBounces: 10 });
    expect(lightning.projectileChains).toBeUndefined();
    const withoutPierce = scoreSpectre({ ...wraith, kit: {
      ...wraith.kit!, combatSkills: [{ ...lightning, projectileAlwaysPierces: false }],
    } });
    expect(withoutPierce.combat.clear).toMatchObject({ packTargets: 1 });
    expect(wraith.viability.combat.clear.output).toBeGreaterThan(withoutPierce.combat.clear.output);
    expect(wraith.viability.combat.boss.output).toBe(withoutPierce.combat.boss.output);
  });

  it("uses the Foundry Nymph railgun's animation and native conversion for lightning hits", () => {
    const nymph = catalog.entries.find(entry => entry.variant === "Plague Nymph Foundry")!;
    const railgun = nymph.kit!.skills.find(skill => skill.id === "MPSPlagueNymphRailGun")!;
    expect(railgun).toMatchObject({ animationCastMs: 2366, projectileAlwaysPierces: true });
    const hits = skillHitRanges(railgun, nymph.damage, viabilityLevel);
    expect(hits.map(hit => hit.type)).toEqual(["physical", "lightning"]);
    expect(hits[1].max / (hits[0].max + hits[1].max)).toBeCloseTo(0.6);
  });

  it("keeps follow-ups, fuses and native suicide detonations in context", () => {
    const fiery = catalog.entries.find(entry => entry.name === "Fiery Zealot" && entry.variant === "Vaal Zealot Spear Fire")!;
    expect(fiery.kit?.combatSkills.find(skill => skill.id === "EDSVaalZealotFireStorm")?.secondaryAction).toBe(true);
    expect(fiery.kit?.skills).toContainEqual(expect.objectContaining({ name: "Fire Projectile", animationCastMs: 1200 }));
    expect(fiery.kit?.skills).toContainEqual(expect.objectContaining({
      name: "Fire Storm", parentAction: expect.objectContaining({ animationCastMs: 2000, cooldownMs: 10000 }),
    }));
    expect(fiery.viability.combat.boss).toMatchObject({ skill: "Fire Projectile", openingSkill: "Fire Storm", interval: 1.2 });
    const guard = catalog.entries.find(entry => entry.id === "vaal-guard-grenade")!;
    const grenadeOnly = { ...guard, kit: { ...guard.kit!, combatSkills: guard.kit!.combatSkills.filter(skill => skill.id === "MMSVaalGuardGrenade") } };
    const grenade = scoreSpectre(grenadeOnly, guard.spirit).combat;
    expect(grenade.clear).toMatchObject({ skill: "Explosive Grenade", interval: 2, fuse: 1.5 });
    expect(grenade.clear.contactsPerSecond).toBeCloseTo(grenade.clear.packTargets * 0.7 / 2 * grenade.clear.attackUptime * Math.exp(-1.5 / 2));
    // One second is spent switching stance. At 691 ms to launch plus a
    // 1500 ms fuse, three detonations fit in the remaining seven seconds.
    expect(grenade.boss.contactsPerSecond).toBeCloseTo(grenade.boss.attackUptime * 3 / 7);
    for (const [windowSeconds, explosions] of [[8.18, 3], [8.20, 4]]) {
      const { boss } = scoreSpectre({ ...grenadeOnly, movementMode: "base" }, guard.spirit,
        { bossCadence: { windowSeconds, burstUse: 1 } }).combat;
      expect(boss.contactsPerSecond).toBeCloseTo(boss.attackUptime * explosions / windowSeconds);
    }
    const sustained = scoreSpectre(grenadeOnly, guard.spirit,
      { bossCadence: { windowSeconds: Infinity, burstUse: 1 } }).combat.boss;
    expect(sustained.contactsPerSecond).toBeCloseTo(sustained.attackUptime / 2);
    const mine = catalog.entries.find(entry => entry.name === "Skitter Mine")!;
    const detonation = scoreSpectre(mine, mine.spirit).combat;
    expect(mine.kit?.combatSkills).toContainEqual(expect.objectContaining({ id: "SkitterMineDetonate", endsSummon: true }));
    expect(detonation.clear.contactsPerSecond).toBeCloseTo(detonation.clear.attackUptime / 5);
    expect(detonation.boss.contactsPerSecond).toBe(0);
  });

  it("uses the spear rig timing for Blood Mortar and both Lightning Blast actors", () => {
    const blood = catalog.entries.find(entry => entry.variant === "Vaal Zealot Spear Blood")!;
    expect(blood.kit?.skills).toContainEqual(expect.objectContaining({ name: "Blood Mortar", animationCastMs: 1200 }));
    expect(blood.viability.combat.boss).toMatchObject({ skill: "Blood Mortar", interval: 1.2 });
    for (const name of ["Powered Zealot", "Chaos Zealot"]) {
      const zealot = catalog.entries.find(entry => entry.name === name && entry.variant === "Spark")!;
      expect(zealot.kit?.skills).toContainEqual(expect.objectContaining({
        name: "Lightning Blast", parentAction: expect.objectContaining({ animationCastMs: 1200, cooldownMs: 10500 }),
      }));
      expect(zealot.viability.combat.boss).toMatchObject({ skill: "Spark", openingSkill: "Lightning Blast" });
    }
  });

  it("keeps each action's clip weights separate and limits unverified boss contacts", () => {
    const siren = catalog.entries.find(entry => entry.name === "Ghastly Siren")!;
    const common = { tags: ["Attack", "Melee"], attackHit: true, animationCastMs: 1000 };
    const basic = { ...common, id: "swing", name: "Swing", animationHits: [[1]] };
    const whip = { ...common, id: "whip", name: "Whip", animationHits: [[0.4, 0.4, 0.4, 0.4, 0.4]],
      bossAdditionalContactsUnverified: true };
    const score = (combatSkills: NonNullable<typeof siren.kit>["combatSkills"]) => scoreSpectre({
      ...siren, kit: { ...siren.kit!, combatSkills },
    }, 450, { reservationEfficiency: 40 }).combat;

    const solo = score([basic]);
    const conservative = score([basic, whip]);
    expect(conservative.clear.skill).toBe("Whip");
    expect(score([whip]).clear.output).toBeCloseTo(2 * solo.clear.output);
    expect(conservative.clear.output).toBeCloseTo((.75 * 2 + .25) * solo.clear.output);
    expect(conservative.boss.skill).toBe("Swing");
    expect(score([whip]).boss.output).toBeCloseTo(0.4 * solo.boss.output);
    const repeats = score([basic, { ...whip, bossAdditionalContactsUnverified: false }]);
    expect(repeats.boss.output).toBeCloseTo(2 * solo.boss.output);
    expect(repeats.clear.output).toBe(conservative.clear.output);
  });

  it("uses animation hit windows with the actual damage multipliers", () => {
    const kinarha = catalog.entries.find(entry => entry.name === "Kinarha")!;
    const dancer = catalog.entries.find(entry => entry.name === "Faridun Bladedancer" && entry.variant === "Mutewind Woman Dual Sword")!;
    const wasp = catalog.entries.find(entry => entry.name === "Gargantuan Wasp")!;
    expect(kinarha.kit?.animationCombo?.hits).toEqual([[1, 1]]);
    expect(dancer.kit?.animationCombo?.hits).toEqual([[0.4, 0.5, 0.4, 0.5], [0.5, 0.4], [0.4, 0.4, 0.6], [0.5, 0.6, 0.4]]);
    expect(wasp.kit?.animationCombo?.hits).toEqual([[0.4, 0.4, 0.4, 0.4, 0.4, 0.4], [0.6, 0.6]]);
    const kinarhaBoss = kinarha.viability.combat.boss;
    expect(kinarhaBoss.contactsPerSecond).toBeCloseTo(kinarha.viability.copies * 2 / 1.005 * kinarhaBoss.attackUptime);
    expect(dancer.viability.combat.boss.combo).toBe(true);
    expect(dancer.kit?.skills).toContainEqual(expect.objectContaining({
      name: "Whirling Blades", attackDamagePercent: 80, cooldownMs: 5000,
    }));
    expect(wasp.viability.combat.boss.combo).toBe(true);
  });

  it("uses linked damage once on its action timer and reserves time for the opener", () => {
    const guard = catalog.entries.find(entry => entry.id === "eternal-guard")!;
    expect(guard.kit?.linkedEffects).toMatchObject({ EASStalkerTeleportStrike: "GAStalkerTeleportStrike" });
    expect(guard.viability.combat.boss).toMatchObject({ skill: "Basic Attack", openingSkill: "Teleport Strike" });
    const basicOnly = { ...guard, kit: { ...guard.kit!, combatSkills: guard.kit!.combatSkills.filter(skill => skill.id === "MeleeAtAnimationSpeedComboTEMP") } };
    const teleportOnly = { ...guard, kit: { ...guard.kit!, combatSkills: guard.kit!.combatSkills.filter(skill => skill.id.includes("TeleportStrike")) } };
    const basic = scoreSpectre(basicOnly).combat.boss;
    const teleport = scoreSpectre(teleportOnly).combat.boss;
    expect(teleport.attackUptime).toBeGreaterThan(basic.attackUptime);
    expect(guard.viability.combat.boss.contactsPerSecond).toBeCloseTo(basic.contactsPerSecond * (1 - 1 / 3) + teleport.contactsPerSecond);
    const elite = catalog.entries.find(entry => entry.variant === "Death Knight Necropolis Elite")!;
    expect(elite.viability.combat.boss).toMatchObject({ skill: "Basic Attack", openingSkill: "Overhead Slam" });
    expect(elite.kit?.combatSkills.filter(skill => skill.name?.includes("follow-up")).every(skill => skill.secondaryAction)).toBe(true);
  });

  it.each([
    ["forgotten-crawler", "TBFallenGodCrawlerBeam", "GSForgottenCrawlerLightning", "Lightning Discharge", 6],
    ["metadata/monsters/leaguehellscape/palefaction/hellscapepaleelite2__", "TCHellscapePaleElite2Charge",
      "GSHellscapePaleElite2Charge", "Charge Discharge", 8],
  ] as const)("uses a single cooldown for both hits from %s's linked action", (id, parent, payload, name, cooldown) => {
    const spectre = catalog.entries.find(entry => entry.id === id)!;
    expect(spectre.kit?.linkedEffects?.[parent]).toBe(payload);
    const linkedOnly = { ...spectre, kit: {
      ...spectre.kit!,
      combatSkills: spectre.kit!.combatSkills.filter(skill => skill.id === parent || skill.id === payload),
    } };
    const boss = scoreSpectre(linkedOnly, spectre.spirit).combat.boss;
    expect(boss).toMatchObject({ skill: name, interval: cooldown });
    expect(boss.contactsPerSecond).toBeCloseTo(2 * boss.attackUptime / cooldown);
    expect(spectre.viability.combat.boss.openingSkill).toBe(name);
  });

  it("keeps Bloodrite Guard's Sacrifice Blast visible without assuming an independent cast", () => {
    const guards = catalog.entries.filter(entry => entry.name === "Bloodrite Guard"
      && entry.kit?.skills.some(skill => skill.id === "GSBloodMageSacrificeBlast"));
    expect(guards).toHaveLength(6);
    for (const guard of guards) {
      expect(guard.kit?.skills).toContainEqual(expect.objectContaining({ name: "Sacrifice Blast", unverifiedCadence: true }));
      expect(guard.viability.combat.boss).toMatchObject({ skill: "Basic Attack", openingSkill: undefined });
    }
  });

  it("limits one-shot cart damage", () => {
    const cart = catalog.entries.find(entry => entry.variant === "Drudge Bedrock Blaster Minecart")!;
    expect(cart.viability.combat.clear).toMatchObject({ skill: "Cart Explosion", endsSummon: true });
    expect(cart.viability.combat.boss.contactsPerSecond).toBe(0);
  });

  it("uses a verified cold explosion for Bossing when a Nova's repeat rate is unverified", () => {
    // The Runemarked Tempest Wraith source is absent from 1.0. Keep its cadence as a regression case.
    const scaling = { incrementalEffectiveness: 0.1, damageIncrementalEffectiveness: 0.0175 };
    const skills = [{
      id: "GSWraithSpookyRunemarkedIceLightningNova", name: "Ice-lightning Nova",
      tags: ["Spell", "Area", "Cold", "Lightning"], castMs: 1000, minimumActionMs: 2165, repeatRateUnverified: true,
      spellHit: { ...scaling, baseEffectiveness: 10, ranges: [
        { type: "cold", min: 0.4, max: 0.6, scalesWithLevel: true },
        { type: "lightning", min: 0.25, max: 0.75, scalesWithLevel: true },
      ] },
    }, {
      id: "GraveyardSpookyGhostExplode", name: "Cold Explosion", tags: ["Spell", "Area", "Cold"],
      castMs: 2500, cooldownMs: 5000,
      spellHit: { ...scaling, baseEffectiveness: 7, ranges: [{ type: "cold", min: 0.8, max: 1.2, scalesWithLevel: true }] },
    }];
    const wraith = {
      id: "tempest-wraith", name: "Tempest Wraith", role: "Caster", skills: "", encounters: [],
      spirit: 71, life: 160, damage: 160, attackTimeMs: 1500, movementSpeed: 37, movementTags: ["medium_movement"],
      monsterId: "Metadata/Monsters/Wraith/Runemarked/WraithSpookyRunemarked", sourceUrl: "https://poe2db.tw/us/Tempest_Wraith",
      kit: {
        skills: skills.map(skill => ({ ...skill, parentAction: undefined })),
        combatSkills: skills,
      },
    };
    const { clear, boss } = scoreSpectre(wraith).combat;
    expect(clear).toMatchObject({ skill: "Ice-lightning Nova", interval: 2.165 });
    expect(boss).toMatchObject({ skill: "Cold Explosion", interval: 5, openingSkill: undefined });
  });

  it.each([
    ["Nymph Wasp", undefined, "Sand Laser", 1000, 2.366],
    ["Desiccated Lich", "Sand Golemancer", "Sand Projectile", 1000, 1.65],
    ["Desiccated Lich", "Sand Golemancer Sanctum Trial", "Sand Projectile", 1000, 2.5],
    ["Desiccated Lich", "Sand Golemancer Sanctum Trial Time", "Sand Projectile", 1000, 1.65],
    ["Chaotic Zealot", "Vaal Zealot Spear Chaos", "Chaos Mortar", 1200, 1.2],
    ["Gelid Zealot", "Vaal Zealot Spear Cold", "Cold Projectile", 1200, 1.2],
    ["Doryani's Elite", "Vaal Humanoid Cannon Fire", "Napalm Mortar", 1000, 1.6],
    ["Cannon Transcendent", undefined, "Napalm Mortar", 1000, 1.6],
  ] as const)("uses the actor's projectile animation for %s %s", (name, variant, skill, castMs, interval) => {
    const spectre = catalog.entries.find(entry => entry.name === name && entry.variant === variant)!;
    const boss = spectre.viability.combat.boss;
    expect(spectre.kit?.skills).toContainEqual(expect.objectContaining({
      name: skill, castMs, animationCastMs: interval * 1000,
    }));
    expect(boss).toMatchObject({ skill, interval, openingSkill: undefined });
    expect(boss.contactsPerSecond).toBeCloseTo(spectre.viability.copies * boss.attackUptime / interval);
  });

  it.each(["Corrupted Elite Guard"])(
    "limits Iron Thaumaturgist %s to one Fireball hit per cast against a boss", variant => {
      const source = catalog.entries.find(entry => entry.name === "Iron Thaumaturgist" && entry.variant === variant)!;
      // Isolate the hit-count bounds from the separately modeled Ignite.
      const entry = { ...source, options: { hitsOnly: true } };
      const guard = { ...entry, viability: scoreSpectre(entry, 300) };
      const { boss, clear } = guard.viability.combat;
      const withIgnite = scoreSpectre(source, 300).combat.boss;
      expect(withIgnite.contactsPerSecond).toBe(boss.contactsPerSecond);
      expect(withIgnite.ignite).toBeGreaterThan(0);
      expect(withIgnite.score).toBe(60);
      expect(guard.kit?.animationCombo).toEqual({ effectId: "MPSCorruptedCourtGuardFireball", hits: [[1], [1, 1]] });
      expect(boss).toMatchObject({ skill: "Fireball", bossFirstContactOnly: true, interval: 1.416, score: 59 });
      expect(boss.contactsPerSecond).toBeCloseTo(guard.viability.copies * boss.attackUptime / boss.interval);
      expect(clear).toMatchObject({ skill: "Fireball", combo: true, interval: 1.416, score: 54 });
      expect(bossingScoreRange(guard)).toMatchObject({
        min: 56, max: 67,
        scenarios: [
          { score: 56, assumption: "Fireball · 1.666 s clip · 1 hit" },
          { score: 62, assumption: "Fireball · 1.166 s clip · 1 hit" },
          { score: 67, assumption: "Fireball · 1.666 s clip · 2 hits (unverified)", unverified: true },
        ],
      });
      const twoCopies = { ...guard, viability: scoreSpectre(guard, 2 * guard.spirit) };
      expect(bossingScoreRange(twoCopies)).toMatchObject({ min: 41, max: 53 });
      const unaffordable = { ...guard, viability: scoreSpectre(guard, guard.spirit - 1) };
      expect(bossingScoreRange(unaffordable)).toEqual({ min: 0, max: 0, scenarios: [] });
    },
  );

  it("explains the Bossing range from Lightning Blast usage while retaining the catalog score", () => {
    const entry = catalog.entries.find(entry => entry.name === "Chaos Zealot" && entry.variant === "Spark")!;
    const zealot = { ...entry, viability: scoreSpectre(entry, 300) };
    expect(bossingScoreRange(zealot)).toMatchObject({
      min: 68, max: 69,
      scenarios: [
        { score: 68, assumption: "Skip Lightning Blast" },
        { score: 69, assumption: "Lightning Blast in 8 s window" },
      ],
    });
    expect(zealot.viability.combat.boss.score).toBe(69);
  });

  it("uses the reservation efficiency preset for copy counts, affordable filtering, and Bossing ranges", () => {
    const chaos = catalog.entries.find(entry => entry.name === "Chaos Zealot" && entry.variant === "Spark")!;
    const reservationEfficiency = reservationEfficiencyPreset;
    const adjusted = { ...chaos, viability: scoreSpectre(chaos, 450, { reservationEfficiency }) };
    expect(chaos.viability).toMatchObject({ budget: 450, copies: 11, spiritCost: 39 });
    expect(adjusted.viability).toMatchObject({ budget: 450, copies: 16, spiritCost: 28, reservationEfficiency: 40 });
    expect(spectreSpiritCost(67, reservationEfficiency)).toBe(48);
    expect(spiritCapacity(450, adjusted.viability.spiritCost)).toEqual({ copies: 16, forNext: 26 });
    const filters = { ...defaults, budget: 28, affordable: true };
    expect(filterSpectres([chaos], filters)).toEqual([]);
    expect(filterSpectres([adjusted], filters)).toEqual([adjusted]);

    const sameCopies = { ...chaos, viability: scoreSpectre(chaos, 16 * chaos.spirit) };
    expect(adjusted.viability.combat).toEqual(sameCopies.viability.combat);
    expect(bossingScoreRange(adjusted)).toEqual(bossingScoreRange(sameCopies));
  });

  it("scores Volatile Boar's charge as a single detonation per copy in Clear", () => {
    const boar = catalog.entries.find(entry => entry.name === "Volatile Boar")!;
    expect(boar.kit?.linkedEffects?.TCExplodingPigCharge).toBe("GSExplodingPigExplode");
    const oneBoar = scoreSpectre(boar, boar.spirit).combat;
    expect(oneBoar.clear).toMatchObject({ skill: "Charge Explosion", endsSummon: true });
    expect(oneBoar.clear.contactsPerSecond).toBeCloseTo(oneBoar.clear.attackUptime / 5);
    expect(boar.viability.combat.boss).toMatchObject({ skill: "Basic Attack", openingSkill: undefined });
  });

  it("scores one fire impact per Foul Blacksmith mortar throw", () => {
    const blacksmith = catalog.entries.find(entry => entry.name === "Foul Blacksmith")!;
    expect(blacksmith.kit?.linkedEffects?.MMSCenobiteMortarExplode).toBe("EDSCenobiteLeashImpact");
    expect(blacksmith.kit?.combatSkills).toContainEqual(expect.objectContaining({
      id: "EDSCenobiteLeashImpactWall", secondaryAction: true,
    }));
    expect(blacksmith.kit?.skills).toContainEqual(expect.objectContaining({
      name: "Fire Mortar Impact", parentAction: expect.objectContaining({ animationCastMs: 2333, noDirectDamage: true }),
    }));
    const boss = blacksmith.viability.combat.boss;
    expect(boss).toMatchObject({ skill: "Fire Mortar Impact", interval: 2.333, openingSkill: undefined });
    expect(boss.contactsPerSecond).toBeCloseTo(blacksmith.viability.copies * boss.attackUptime / boss.interval);
  });

  it("uses unnamed damage skills and distinguishes base estimates from extracted hits", () => {
    const shaman = catalog.entries.find(entry => entry.name === "Azak Shaman" && entry.variant === "Vaal Savage Shaman")!;
    expect(shaman.kit?.combatSkills).toContainEqual(expect.objectContaining({ id: "MPSVaalSavageShamanFireball", spellHit: expect.any(Object) }));
    expect(shaman.kit?.skills.every(skill => skill.id !== "MPSVaalSavageShamanFireball")).toBe(true);
    expect(shaman.viability.basis).toBe("Extracted skill model");
    expect(shaman.viability.categories[0].reason).toContain("Unnamed fire projectile spell");
    const sapling = catalog.entries.find(entry => entry.name === "Bane Sapling")!;
    expect(sapling.viability.basis).toBe("Extracted skill model");
    expect(sapling.viability.combat.boss).toMatchObject({ skill: "Mortar impact", interval: 2 });
    const knight = catalog.entries.find(entry => entry.name === "Runed Knight")!;
    expect(knight.viability.combat.boss).toMatchObject({ skill: "Lightning projectile", interval: 1.233 });
    const unresolved = catalog.entries.find(entry => entry.name === "Precursor Relocater")!;
    expect(unresolved.viability.basis).toBe("Base damage estimate");
    expect(unresolved.viability.combat.boss.skill).toBe("Base attack estimate");
  });

  it("excludes follow-up and non-damaging carrier effects from repeatable-hit scoring", () => {
    const serpent = catalog.entries.find(entry => entry.name === "Serpent Shaman" && !entry.variant)!;
    expect(serpent.kit?.combatSkills).toContainEqual(expect.objectContaining({ id: "GSSerpentClanSpellNova", secondaryAction: true }));
    expect(serpent.kit?.combatSkills).toContainEqual(expect.objectContaining({ id: "DeceleratingProjectileSerpentClan", noDirectDamage: true }));
    expect(serpent.viability.categories[0].reason).toContain("Basic Attack");
  });

  it("uses the rounded mean of displayed Clear and Bossing scores for Overall", () => {
    for (const entry of catalog.entries) {
      const adjusted = scoreSpectre(entry, 450, { reservationEfficiency: reservationEfficiencyPreset });
      for (const { score, combat, categories } of [entry.viability, adjusted]) {
        expect(score).toBe(Math.round((combat.clear.score + combat.boss.score) / 2));
        expect(score).toBe(Math.round(categories.reduce((sum, part) => sum + part.points, 0)));
      }
    }
  });

  it("explains Overall as bounded component points and responds to changes in stats", () => {
    const zealot = catalog.entries.find(entry => entry.name === "Chaos Zealot" && entry.variant === "Spark")!;
    const score = scoreSpectre(zealot)!;
    expect(score.categories.reduce((sum, category) => sum + category.max, 0)).toBe(100);
    expect(score.categories.every(category => category.points >= 0 && category.points <= category.max)).toBe(true);
    const slower = scoreSpectre({ ...zealot, movementSpeed: 20 })!;
    expect(slower.score).toBeLessThan(score.score);
    expect(scoreSpectre({ ...zealot, spirit: 95 })!.score).toBeLessThan(score.score);
    expect(scoreSpectre({ ...zealot, kit: undefined }).basis).toBe("Base damage estimate");
  });

  it("reduces actual damage delivery as movement slows, especially while clearing", () => {
    const elite = catalog.entries.find(entry => entry.variant === "Death Knight Necropolis Elite")!;
    const lineups = [11, 25, 32, 43, 52].map(movementSpeed => scoreSpectre({ ...elite, movementSpeed }).combat);
    for (const [index, { clear, boss }] of lineups.entries()) {
      expect(clear.attackUptime).toBeLessThan(boss.attackUptime);
      if (!index) continue;
      for (const scenario of ["clear", "boss"] as const) {
        expect(lineups[index][scenario].contactsPerSecond).toBeGreaterThan(lineups[index - 1][scenario].contactsPerSecond);
        expect(lineups[index][scenario].output).toBeGreaterThan(lineups[index - 1][scenario].output);
      }
    }
    expect(lineups[0].clear.attackUptime).toBeLessThan(0.15);
    expect(lineups[1].clear.attackUptime).toBeLessThan(0.4);
    expect(lineups[2].clear.packs[0].attackUptime).toBeCloseTo(0.525);
    expect(lineups[2].clear.packs[2].attackUptime).toBeLessThan(0.525);
    expect(lineups[4].clear.packs[0].attackUptime).toBeGreaterThan(0.85);
    const spark = catalog.entries.find(entry => entry.name === "Chaos Zealot" && entry.variant === "Spark")!;
    const slowSpark = scoreSpectre({ ...spark, movementSpeed: elite.movementSpeed }).combat;
    expect(slowSpark.clear.attackUptime).toBeGreaterThan(elite.viability.combat.clear.attackUptime);
    expect(slowSpark.boss.shockUptime).toBeLessThan(spark.viability.combat.boss.shockUptime);
  });

  it("tracks each matched wild form once and calculates a cost for every summoned variant", () => {
    const variants = catalog.entries.map(entry => entry.spectreId ?? entry.monsterId);
    const wild = catalog.entries.flatMap(entry => [entry.monsterId, ...(entry.alternateMonsterIds ?? [])]);
    expect(new Set(variants).size).toBe(catalog.entries.length);
    expect(new Set(wild).size).toBe(wild.length);
    expect(wild).toHaveLength(catalog.coverage.sourceForms);
    expect(catalog.entries.every(entry => Number.isSafeInteger(entry.spirit) && entry.spirit > 0)).toBe(true);
  });

  it("keeps boss companions and summoned-only records out of the Bind Spectre catalog", () => {
    const listedIds = new Set(catalog.entries.flatMap(entry => [
      entry.monsterId, entry.spectreId, ...(entry.alternateMonsterIds ?? []),
    ]));
    for (const { summonId } of catalog.coverage.captureExclusions) {
      expect(listedIds.has(summonId)).toBe(false);
    }

    for (const query of ["Zekoa", "Ashar", "Mighty Silverfist", "Rathbreaker", "Rhoa Companion", "Wild Bear Spirit"]) {
      expect(filterSpectres(catalog.entries, { ...defaults, query })).toEqual([]);
    }
    expect(catalog.coverage.captureExclusions).toContainEqual(expect.objectContaining({
      name: "Zekoa, the Headcrusher", reason: "boss-companion-model",
    }));
    const [vulture] = filterSpectres(catalog.entries, { ...defaults, query: "Vile Vulture Deshar" });
    expect(vulture?.spectreId).toBe("Metadata/Monsters/VultureZombie/VultureDemonSpectre");
  });

  it("excludes the two unkillable Maraketh guards even with all visibility filters off", () => {
    for (const [name, suffix] of [["Emal", "01___"], ["Tanim", "02"]]) {
      const summonId = "Metadata/Monsters/MarakethGuards/MarakethHeroGuard" + suffix;
      expect(catalog.coverage.captureExclusions).toContainEqual(expect.objectContaining({
        name, summonId, reason: "unkillable-allied-guard",
      }));
      expect(filterSpectres(catalog.entries, { ...defaults, query: name, hideUnverified: false })
        .some(entry => entry.name === name)).toBe(false);
    }
  });

  it("excludes unusable corpses and the cosmetic burrower by ID while keeping their playable variants", () => {
    const exclusions = catalog.coverage.captureExclusions;
    expect(exclusions.filter(e => e.reason === "actor-corpse-unusable")).toHaveLength(27);
    expect(exclusions).toContainEqual(expect.objectContaining({
      summonId: "Metadata/Monsters/Mtx/BrambleBash/BrambleBurrower", reason: "unkillable-cosmetic-actor",
    }));
    const ids = new Set(catalog.entries.map(e => e.monsterId));
    expect(ids.has("Metadata/Monsters/MudBurrower/BrambleBurrower")).toBe(true);
    for (const name of ["Mauler", "Cloven", "Brutaliser", "Crawler", "Stalker", "Stag", "Satyr"]) {
      const fullName = "Forgotten " + name;
      expect(exclusions).toContainEqual(expect.objectContaining({ name: fullName, reason: "actor-corpse-unusable" }));
      expect(catalog.entries.some(e => e.name === fullName && e.encounters.some(area => area.act === 5))).toBe(true);
    }
  });

  it("matches the 1.0.1 Nexus of Nightmare pack and refreshed summon stats", () => {
    const [vermin] = filterSpectres(catalog.entries, {
      ...defaults, query: "Serrated Vermin", availability: "act6", hideSlower: true,
    });
    expect(vermin).toMatchObject({
      encounters: [{ name: "Nexus of Nightmare", act: 6, areaLevel: 64 }],
      spirit: 32, life: 100, damage: 100, movementSpeed: 39, attackTimeMs: 690,
      kit: { skills: [{ id: "MeleeAtAnimationSpeed", name: "Basic Attack" }] },
    });
    const cost = spectreSpiritCost(vermin.spirit, reservationEfficiencyPreset);
    expect(cost).toBe(23);
    expect(spiritCapacity(450, cost).copies).toBe(19);
    expect(catalog.entries.find(e => e.name === "Restless Screamer")).toMatchObject({
      spirit: 53, life: 140, damage: 140,
    });
    expect(catalog.entries.find(e => e.name === "Dread Abomination")?.movementTags).toEqual(["very_fast_movement"]);
  });

  it("filters the new campaign acts and shows skills for the exact summoned forms", () => {
    const harbour = { ...defaults, query: "twilight order officer oriath harbour" };
    expect(filterSpectres(catalog.entries, { ...harbour, availability: "act4" })).toEqual([]);
    const [officer] = filterSpectres(catalog.entries, { ...harbour, availability: "act5" });
    expect(officer.spirit).toBe(65);
    expect(officer.kit?.skills).toContainEqual(expect.objectContaining({
      name: "Spectre Smite", cooldownMs: 12_000, attackDamagePercent: 120,
    }));
    expect(officer.kit?.combatSkills).toContainEqual(expect.objectContaining({
      id: "GATwilightOfficerSmite", secondaryAction: true, cooldownMs: 5500,
    }));

    const dream = { ...defaults, query: "maraketh blade asala" };
    expect(filterSpectres(catalog.entries, { ...dream, availability: "act5" })).toEqual([]);
    const [blade] = filterSpectres(catalog.entries, { ...dream, availability: "act6" });
    expect(blade.spirit).toBe(50);
    expect(blade.kit?.skills).toContainEqual(expect.objectContaining({
      name: "Whirling Blades", attackMs: 1066, cooldownMs: 5000, attackDamagePercent: 80,
    }));
    expect(visibleEncounters(blade, "endgame")).toEqual([]);

    const endgame = filterSpectres(catalog.entries, { ...defaults, availability: "endgame" });
    expect(endgame.length).toBeGreaterThan(0);
    expect(endgame.every(entry => visibleEncounters(entry, "endgame").some(area => area.stage === "endgame"))).toBe(true);
  });

  it("can reveal variants without an encounter in all locations, including by exact metadata ID", () => {
    const unknown = catalog.entries.find(entry => entry.encounters.length === 0)!;
    expect(unknown).toBeDefined();
    const filters = { ...defaults, query: unknown.monsterId };
    expect(filterSpectres([unknown], filters)).toEqual([]);
    expect(filterSpectres([unknown], { ...filters, hideUnverified: false })).toEqual([unknown]);
    expect(filterSpectres([unknown], { ...filters, hideUnverified: false, availability: "act4" })).toEqual([]);
  });

  it("defaults to the fastest available speed with no switch cost for base fallbacks", () => {
    const brute = catalog.entries.find(e => e.name === "Azak Brute")!;
    expect(movementScenario(brute)).toEqual({ mode: "run", speed: 53.1, transition: 1.6 });
    expect(movementLabel(brute)).toBe("Very fast");
    expect(brute.viability).toEqual(scoreSpectre({ ...brute, movementMode: "run" }));
    expect(brute.viability.score).toBeGreaterThan(scoreSpectre({ ...brute, movementMode: "base" }).score);
    const dread = catalog.entries.find(e => e.name === "Dread Abomination")!;
    expect(movementScenario(dread)).toEqual({ mode: "base", speed: 55, transition: 0 });
    expect(movementScenario({ ...dread, movementMode: "walk" }).speed).toBe(22);
    expect(movementScenario({ ...brute, movementMode: "walk" })).toEqual({ mode: "base", speed: 15, transition: 0 });

    for (const entry of catalog.entries) {
      const available = [entry.movementSpeed, entry.evidence?.run?.speed, entry.evidence?.walk?.speed]
        .filter((value): value is number => value !== undefined);
      expect(movementScenario(entry).speed).toBe(Math.max(...available));
      expect(movementScenario({ ...entry, movementMode: "walk" }).speed).toBe(Math.min(...available));
    }
  });

  it("keeps the speed filters, tag search and movement ordering in sync with the selected model", () => {
    const filters = { ...defaults, ...defaultSpectreVisibility, sort: "movement" as const };
    const fastest = filterSpectres(catalog.entries, filters);
    const base = filterSpectres(catalog.entries.map(e => ({ ...e, movementMode: "base" })), filters);
    const slowest = filterSpectres(catalog.entries.map(e => ({ ...e, movementMode: "walk" })), filters);
    expect([fastest.length, base.length, slowest.length]).toEqual([291, 249, 201]);
    expect(fastest.filter(e => !base.some(other => other.id === e.id))).toHaveLength(42);
    expect(fastest.some(e => e.name === "Azak Brute")).toBe(true);
    expect(base.some(e => e.name === "Azak Brute")).toBe(false);
    expect(slowest.some(e => e.name === "Dread Abomination")).toBe(false);
    expect(fastest.some(e => e.name === "Nymph Wasp")).toBe(false);
    for (const pool of [fastest, base, slowest]) {
      const speeds = pool.map(e => movementScenario(e).speed);
      expect(speeds).toEqual([...speeds].sort((a, b) => b - a));
    }
    const shrike = catalog.entries.find(e => e.name === "Raven Shrike")!;
    expect(filterSpectres([shrike], { ...filters, movement: "Fast", query: "fast_movement" })).toHaveLength(1);
    expect(filterSpectres([shrike], { ...filters, query: "slow_movement" })).toHaveLength(0);
    expect(movementLabel({ ...shrike, movementMode: "base" })).toBe("Slow");
    expect(shrike.movementTags).toContain("slow_movement");
  });

  it("hides the 19 unverified captures independently of speed, location and score order", () => {
    const filters = { ...defaults, hideUnverified: false, hideSlower: false };
    expect(defaultSpectreVisibility.hideUnverifiedCaptures).toBe(true);
    const reviewed = catalog.entries.filter(e => e.captureUnverified);
    expect(reviewed).toHaveLength(19);
    expect(reviewed.filter(e => e.encounters.length)).toHaveLength(3);
    expect(reviewed.filter(e => e.name === "Quadrilla").map(e => e.variant).sort())
      .toEqual(["Quadrilla Caged", "Quadrilla Incursion"]);
    for (const sort of ["clear", "boss", "viability"] as const) {
      const visible = filterSpectres(catalog.entries, { ...filters, sort });
      const all = filterSpectres(catalog.entries, { ...filters, sort, hideUnverifiedCaptures: false });
      expect(all).toHaveLength(catalog.entries.length);
      expect(visible.map(e => e.id)).toEqual(all.filter(e => !e.captureUnverified).map(e => e.id));
      expect(visible.filter(e => e.name === "Quadrilla").map(e => e.monsterId)).toEqual(["Metadata/Monsters/Quadrilla/Quadrilla"]);
    }
    const corpse = { ...defaults, query: "Metadata/Monsters/Zombies/Maraketh/MarakethZombieCorpse" };
    expect(filterSpectres(catalog.entries, corpse)).toHaveLength(0);
    expect(filterSpectres(catalog.entries, { ...corpse, hideUnverifiedCaptures: false })
      .map(e => e.name)).toEqual(["Maraketh Undead"]);
  });

  it("defaults to hiding unverified locations and medium-or-slower variants independently", () => {
    const filters = { ...defaults, ...defaultSpectreVisibility };
    const shown = filterSpectres(catalog.entries, filters);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every(entry => entry.encounters.length > 0)).toBe(true);
    expect(shown.every(entry => !["Medium", "Slow", "Very slow"].includes(movementLabel(entry)))).toBe(true);

    const slowVisible = filterSpectres(catalog.entries, { ...filters, hideSlower: false });
    expect(slowVisible.some(entry => movementLabel(entry) === "Medium")).toBe(true);
    expect(slowVisible.every(entry => entry.encounters.length > 0)).toBe(true);
    const unverifiedVisible = filterSpectres(catalog.entries, { ...filters, hideUnverified: false });
    expect(unverifiedVisible.some(entry => !entry.encounters.length)).toBe(true);
    expect(unverifiedVisible.every(entry => !["Medium", "Slow", "Very slow"].includes(movementLabel(entry)))).toBe(true);
  });
});
