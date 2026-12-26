import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const catalog = JSON.parse(readFileSync(new URL("../data/spectres.json", import.meta.url), "utf8"));
const [tableDir, gameVersion, steamBuild] = process.argv.slice(2);
if (!tableDir || gameVersion !== catalog.gameVersion || Number(steamBuild) !== catalog.steamBuild) {
  throw new Error(`Usage: node scripts/build-spectre-skills.mjs <tables/English> ${catalog.gameVersion} ${catalog.steamBuild}`);
}

const table = name => JSON.parse(readFileSync(join(tableDir, `${name}.json`), "utf8"));
const monsters = new Map(table("MonsterVarieties").map(row => [row.Id.toLowerCase(), row]));
const effects = table("GrantedEffects");
const active = table("ActiveSkills");
const types = table("ActiveSkillType");
const sets = table("GrantedEffectStatSets");
const stats = table("Stats");
const tags = table("Tags");
const mods = table("Mods");
const gameConstants = new Map(table("GameConstants").map(row => [row.Id, row.Value / row.Divisor]));
function positiveConstant(id) {
  const value = gameConstants.get(id);
  if (!(value > 0 && Number.isFinite(value))) throw new Error(`Missing ${id} in the Steam tables.`);
  return value;
}
const spellBaseEffectiveness = positiveConstant("SkillDamageBaseEffectiveness");
const defaultMonsterStats = table("DefaultMonsterStats");
const attackDamageByLevel = Object.fromEntries(defaultMonsterStats
  .map(row => [Number(row.DisplayLevel), row.MinionDamage]));
const ailmentThresholdByLevel = Object.fromEntries(defaultMonsterStats
  .map(row => [Number(row.DisplayLevel), row.AilmentThreshold]));
const shock = {
  chanceScale: positiveConstant("ShockChanceMultiplier") / 100,
  chanceExponent: positiveConstant("AilmentChanceExponent"),
  baseMagnitude: positiveConstant("BaseShockMagnitude") / 100,
  durationSeconds: positiveConstant("BaseShockDuration"),
};
const ailments = {
  igniteChanceScale: positiveConstant("IgniteChanceMultiplier") / 100,
  ignitePerSecond: positiveConstant("IgniteHitDamagePercentPerMinute") / 6000,
  igniteSeconds: positiveConstant("BaseIgniteDuration"),
  flammabilitySeconds: positiveConstant("BaseFlammabilityDuration"),
  poisonPerSecond: positiveConstant("PoisonHitDamagePercentPerMinute") / 6000,
  poisonSeconds: positiveConstant("BasePoisonDuration"),
};
for (const [name, byLevel] of [["minion damage", attackDamageByLevel], ["ailment threshold", ailmentThresholdByLevel]]) {
  if (!Array.from({ length: 100 }, (_, i) => byLevel[i + 1]).every(value => Number.isFinite(value) && value > 0)) {
    throw new Error(`Missing level-based ${name} in the Steam tables.`);
  }
}
const firstLevel = new Map(table("GrantedEffectsPerLevel").filter(row => row.Level === 1)
  .map(row => [row.GrantedEffect, row]));
// Only offer cost-neutral comparisons. A changed reservation multiplier must
// be reflected in the slot budget before a new patch can use these presets.
function support(id, stat) {
  const effect = effects.find(row => row.IsSupport && row.Id === id);
  const set = sets[effect?.StatSet];
  const value = set?.ConstantStatsValues[set.ConstantStats.findIndex(i => stats[i]?.Id === stat)]
    ?? (set?.ImplicitStats.some(i => stats[i]?.Id === stat) ? true : undefined);
  if (value === undefined || firstLevel.get(effect._index)?.ReservationMultiplier !== 100) {
    throw new Error(`Review support effect and reservation for ${id}.`);
  }
  return value;
}
const supports = {
  attackSpeed: support("SupportRapidAttacksPlayerTwo", "attack_speed_+%") / 100,
  projectiles: support("SupportMultishotPlayerTwo", "number_of_additional_projectiles"),
  multishotDamage: 1 + support("SupportMultishotPlayerTwo", "support_multiple_damage_+%_final") / 100,
  multishotSpeed: 1 + support("SupportMultishotPlayerTwo", "support_scattershot_skill_speed_+%_final") / 100,
  pierceLoss: -support("SupportPiercePlayerThree", "support_pierce_damage_+%_final_per_pierced_target") / 100,
  pierce: support("SupportPiercePlayerThree", "always_pierce"),
  meleeSplash: support("SupportMinionMeleeSplashPlayer", "minion_melee_splash"),
};
const setLevels = new Map();
for (const row of table("GrantedEffectStatSetsPerLevel")) {
  if (!setLevels.has(row.StatSet)) setLevels.set(row.StatSet, []);
  setLevels.get(row.StatSet).push(row);
}

// Labels reviewed against the exact game effect. Blank client tooltips are common on monster skills.
const reviewed = {
  VaalZealotLightningSpark: { name: "Spark", featured: true },
  VaalZealotLightningSparkNova: { name: "Spark Nova" },
  GSVaalZealotLightningBlast: { name: "Lightning Blast", tags: ["Lightning"] },
  GTVaalZealotSpearLightningBlast: { name: "Lightning Blast (related action)" },
  MMSVaalZealotBloodMortar: { name: "Blood Mortar" },
  MMSVaalZealotChaosMortar: { name: "Chaos Mortar" },
  MPSVaalZealotColdProjectile: { name: "Cold Projectile" },
  MPSVaalZealotFireProjectile: { name: "Fire Projectile" },
  EDSVaalZealotFireStorm: { name: "Fire Storm" },
  GPSTwilightOrderOverseerRock: { name: "Rock Projectile" },
  GSTwilightOverseerDomesStaffBlast: { name: "Staff Blast" },
  GSTwilightOverseerHolyFireRain: { name: "Holy Fire Rain" },
  EASTwilightOverseerHolyFireRain: { name: "Holy Fire Rain (action)" },
  // Two launch contacts in attack_02 establish separate releases. Same-target damage is unverified.
  MPSCorruptedCourtGuardFireball: { name: "Fireball", bossAdditionalContactsUnverified: true },
  MPSVaalHumanoidCannonNapalm: { name: "Napalm Mortar" },
  SpookyGhostLightningBounce: { name: "Bouncing Lightning", featured: true },
  MPSElectricStingRayProjectile: { name: "Piercing Zap", featured: true },
  MPSPlagueNymphRailGun: { name: "Railgun", featured: true },
  // Ignite Mortar has separate ground and wall impact effects. CenobiteLeash.act maps the throw to attack_02.
  EDSCenobiteLeashImpact: { name: "Fire Mortar Impact", secondaryAction: true },
  EDSCenobiteLeashImpactWall: { secondaryAction: true },
  MeleeAtAnimationSpeedBow: { name: "Basic Shot", bowAttack: true },
  MeleeAtAnimationSpeedLightning: { name: "Basic Attack" },
  DeathKnightSlamEAA: { name: "Overhead Slam", featured: true, useActionTime: true },
  GADeathKnightOverheadslam: { name: "Overhead Slam (follow-up)" },
  GADeathKnightOverheadslamforward: { name: "Overhead Slam (forward follow-up)" },
  // The Officer carries separate wild and Spectre Smite effects in the same actor kit.
  GATwilightOfficerSmite: { secondaryAction: true },
  GATwilightOfficerSmiteSpectre: { name: "Spectre Smite", attackHit: true, featured: true, tags: ["Melee", "Lightning"] },
  MutewindWomanWhirlingBlades: { name: "Whirling Blades", attackHit: true, featured: true },
  KinahraShuriken: { name: "Shuriken", attackHit: true, featured: true },
  MPWKinahraChargedProjectile: { name: "Charged Throw", minimumActionMs: 1492 },
  EASStalkerTeleportStrike: { tags: ["Movement"] },
  GAStalkerTeleportStrike: { name: "Teleport Strike", featured: true },
  VultureDemonLeap: { useActionTime: true },
  GAVultureZombieLeap: { name: "Leaping Strike" },
  GSDrudgeMinerExplodeCart: { name: "Cart Explosion", endsSummon: true },
  GSDrudgeMinerExplode: { name: "Self-detonation", endsSummon: true, minimumActionMs: 1849 },
  // portal_summon_01 reaches contact at 2165 ms. The separate cold spell owns the 5 s cooldown.
  GSWraithSpookyRunemarkedIceLightningNova: { name: "Ice-lightning Nova", minimumActionMs: 2165, repeatRateUnverified: true },
  GraveyardSpookyGhostExplode: { name: "Cold Explosion" },
  TBFallenGodCrawlerBeam: { name: "Lightning Beam" },
  GSForgottenCrawlerLightning: { name: "Lightning Discharge", minimumActionMs: 1272 },
  // The charge starts moving at 603 ms. The end animation discharges at 709 ms, apart from travel time.
  TCHellscapePaleElite2Charge: { name: "Lightning Charge", useActionTime: true, minimumActionMs: 1312 },
  GSHellscapePaleElite2Charge: { name: "Charge Discharge" },
  // Bloodrite's action files lack SpellProjectileUpward. The sacrifice executor belongs to Blood Bather Mage.
  GSBloodMageSacrificeBlast: { name: "Sacrifice Blast", unverifiedCadence: true },
  TCExplodingPigCharge: { name: "Charge", useActionTime: true },
  // ExplosivePig.ot hides the boar at impact. GGG's 0.2.0 Hotfix 7 treats repeated blasts without death as unintended.
  GSExplodingPigExplode: { name: "Charge Explosion", minimumActionMs: 1866, endsSummon: true },
  MMSVaalGuardGrenade: { featured: true, attackHit: true },
  MMSVaalGuardOilTrap: { tags: ["Utility"] },
  MMSVaalGuardGrenadeDeath: { name: "Explosive Grenade on Death", onDeath: true, attackHit: true },
  MMSVaalGuardOilTrapDeath: { name: "Oil Grenade on Death", onDeath: true },
  MASExtraAttackDistance6: { name: "Long-Reach Strike", featured: true, attackHit: true },
  MeleeAtAnimationSpeedComboTEMP2: { name: "Melee Combo" },
  DTTPlagueBringerDash: { name: "Dash", tags: ["Movement"] },
  GSTwilightOrderPlagueNymphLaser: { name: "Sand Laser" },
  MPSTwilightOrderPlagueNymphRailGun: { name: "Railgun" },
  MPSSandGolemancerProjectile: { name: "Sand Projectile" },
  TCBloodElementalGush: { name: "Blood Charge", featured: true },
  MPSBloodElementalProj: { name: "Blood Projectile" },
};

// Slots follow damage_statset_index in the contact patterns of the corresponding .ao.
// An array represents one animation in the sequence selected by the actor's .act.
// Fireball's attack_01 and attack_02 use the base damage set, with one and two launch contacts.
const guardFireballContacts = ["MPSCorruptedCourtGuardFireball", [[0], [0, 0]]];
const comboAnimations = {
  "metadata/monsters/kinarha/kinarha.act": ["MeleeAtAnimationSpeed", [[0, 0]]],
  "metadata/monsters/mutewind/banditwoman/mutewindbanditwomandualsword.act":
    ["MeleeAtAnimationSpeedComboTEMP", [[5, 4, 5, 4], [4, 5], [5, 5, 3], [4, 3, 5]]],
  "metadata/monsters/plaguebringer/plaguebringer.act":
    ["MeleeAtAnimationSpeedComboTEMP2", [[5, 5, 5, 5, 5, 5], [3, 3]]],
  "metadata/monsters/thecountsguardelitecorruptedmagelesscorrupted/corruptedeliteguard.act": guardFireballContacts,
  "metadata/monsters/thecountsguardelitecorruptedmagelesscorrupted/runemarked/corruptedeliteguardrunemarked.act": guardFireballContacts,
};
// Use rig.amd lengths for the SpellProjectile clips named in the actor's .act.
// The Lich's two clips each release one projectile. Keep the lengths in .act order.
const sandProjectileClips = { MPSSandGolemancerProjectile: [1800, 1500] };
const zealotSpearCasts = {
  MMSVaalZealotBloodMortar: 1200, // spellcast_projectile_spear_01
  GTVaalZealotSpearLightningBlast: 1200, // spellcast_buff_spear_01
};
// The actor lists both clips without selection weights. These follow attack_01, attack_02.
const guardFireballClips = { MPSCorruptedCourtGuardFireball: [1166, 1666] };
const variableAnimationCasts = {
  "metadata/monsters/thecountsguardelitecorruptedmagelesscorrupted/corruptedeliteguard.act": guardFireballClips,
  "metadata/monsters/thecountsguardelitecorruptedmagelesscorrupted/runemarked/corruptedeliteguardrunemarked.act": guardFireballClips,
  "metadata/monsters/sandgolemancer/sandgolemancer.act": sandProjectileClips,
  "metadata/monsters/sandgolemancer/runemarked/sandgolemancerrunemarked.act": sandProjectileClips,
};
const cannonNapalmCast = { MPSVaalHumanoidCannonNapalm: 1600 };
const animationCasts = {
  "metadata/monsters/cenobite/cenobiteleash/cenobiteleash.act": { MMSCenobiteMortarExplode: 2333 },
  "metadata/monsters/vaalmonsters/zealots/spear/vaalzealotspear.act": {
    ...zealotSpearCasts,
    MMSVaalZealotChaosMortar: 1200,
    MPSVaalZealotColdProjectile: 1200,
    VaalZealotColdEyeOfWinter: 1200,
    MPSVaalZealotFireProjectile: 1200,
    GTVaalZealotSpearFireStorm: 2000,
  },
  "metadata/monsters/leagueultimatum/zealots/spear/vaalzealotspear.act": zealotSpearCasts,
  "metadata/monsters/twilightorder/twilightorderexcavationoverseer/runemarked/twilightorderoverseerrunemarked.act": {
    GPSTwilightOrderOverseerRock: 2166,
  },
  "metadata/monsters/vaalhumanoids/vaalhumanoidcannon/vaalhumanoidcannon.act": cannonNapalmCast,
  "metadata/monsters/leagueincursionnew/transcended/vaalhumanoidcannon/vaalhumanoidcannon.act": cannonNapalmCast,
  "metadata/monsters/plaguenymph/plaguenymph.act": {
    MPSPlagueNymphRailGun: 2366,
    GSTwilightOrderPlagueNymphLaser: 2366,
    MPSTwilightOrderPlagueNymphRailGun: 2366,
  },
  "metadata/monsters/electricstingray/electricstingray.act": { MPSElectricStingRayProjectile: 1466 },
  "metadata/monsters/sandgolemancer/sandgolemancersanctum.act": {
    MPSSandGolemancerProjectile: Math.round((2633 + 2366) / 2),
  },
  "metadata/monsters/wraith/timewraith.act": { MPSSpookyWraithPortalNova: 3000 },
  "metadata/monsters/precursorraptordefender/raptordefender.act": { GSRaptorDefenderRailShot: 3333 },
};
const linkedDamage = {
  GTVaalZealotSpearLightningBlast: "GSVaalZealotLightningBlast",
  GTVaalZealotSpearFireStorm: "EDSVaalZealotFireStorm",
  MMSCenobiteMortarExplode: "EDSCenobiteLeashImpact",
  EASStalkerTeleportStrike: "GAStalkerTeleportStrike",
  VultureDemonLeap: "GAVultureZombieLeap",
  // The beam and discharge share trigger ID 1. The Seraphim's ChargeEnd animation fires discharge_charge.
  TBFallenGodCrawlerBeam: "GSForgottenCrawlerLightning",
  TCHellscapePaleElite2Charge: "GSHellscapePaleElite2Charge",
  TCExplodingPigCharge: "GSExplodingPigExplode",
};

const damageTypes = ["Physical", "Fire", "Cold", "Lightning", "Chaos"];
const statFields = {
  base_number_of_projectiles: "baseProjectiles",
  base_number_of_arrows: "baseProjectiles",
  number_of_projectiles_override: "projectileOverride",
  number_of_additional_projectiles: "extraProjectiles",
  projectile_base_number_of_targets_to_pierce: "projectilePierces",
  spark_min_time_between_target_clearing_ms: "sameTargetIntervalMs",
  base_skill_effect_duration: "durationMs",
  base_secondary_skill_effect_duration: "secondaryDurationMs",
  base_skill_detonation_time: "fuseMs",
  active_skill_base_area_of_effect_radius: "areaRadiusDecimetres",
  "attack_maximum_action_distance_+": "extraReachDecimetres",
  "shock_chance_+%": "increasedShockChancePercent",
  "active_skill_shock_chance_+%_final": "moreShockChancePercent",
  "active_skill_shock_as_though_damage_+%_final": "moreShockDamagePercent",
  "shock_effect_+%": "increasedShockMagnitudePercent",
  "skill_base_oil_movement_speed_+%_final_to_apply": "oilMovementPercent",
  "skill_base_oil_exposure_-_to_total_elemental_resistance": "oilExposurePercent",
  corrupted_blood_on_hit_num_stacks: "corruptedBloodStacks",
  "inflict_%_of_damage_as_corrupted_blood_on_hit": "corruptedBloodDamagePercent",
  corrupted_blood_on_hit_duration: "corruptedBloodDurationMs",
  "ignite_chance_+%": "igniteChanceIncrease",
  "active_skill_ignite_chance_+%_final": "igniteChanceMore",
  "active_skill_ignite_effect_+%_final": "igniteEffectMore",
  "active_skill_poison_effect_+%_final": "poisonEffectMore",
  "poison_chance_+%": "poisonChanceIncrease",
  "base_chance_to_ignite_%": "igniteChance",
  leap_slam_minimum_distance: "leapMinDistance",
  "base_projectile_speed_+%": "projectileSpeedPercent",
  "active_skill_attack_speed_+%_final": "attackSpeedPercent",
};

function readSpellHit(set, setLevel) {
  const ranges = [];
  for (const type of damageTypes) {
    const root = `base_${type.toLowerCase()}_damage`;
    const minIndex = setLevel.FloatStats.findIndex(index => stats[index]?.Id === `spell_minimum_${root}`);
    const maxIndex = setLevel.FloatStats.findIndex(index => stats[index]?.Id === `spell_maximum_${root}`);
    if (minIndex < 0 && maxIndex < 0) continue;
    const min = setLevel.FloatStatsValues[minIndex];
    const max = setLevel.FloatStatsValues[maxIndex];
    const interpolation = setLevel.StatInterpolations[minIndex];
    if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min || max === 0
      || ![1, 3].includes(interpolation) || setLevel.StatInterpolations[maxIndex] !== interpolation) return;
    ranges.push({ type: type.toLowerCase(), min, max, scalesWithLevel: interpolation === 3 });
  }
  if (ranges.length) return {
    baseEffectiveness: set.BaseEffectiveness,
    incrementalEffectiveness: set.IncrementalEffectiveness,
    damageIncrementalEffectiveness: set.DamageIncrementalEffectiveness,
    ranges,
  };
}

function buildSkill(idx) {
  const effect = effects[idx];
  if (!effect || effect.IsSupport) return;
  const skill = active[effect.ActiveSkill];
  const override = reviewed[effect.Id];
  const label = (override?.name ?? skill?.DisplayedName)?.trim();
  const name = label && !/\[DNT|\{\d/i.test(label) ? label : undefined;

  const set = sets[effect.StatSet];
  const level = firstLevel.get(idx);
  const skillSetLevels = setLevels.get(effect.StatSet);
  const setLevel = skillSetLevels?.find(row => row.GemLevel === 1);
  const flags = new Set(set?.ImplicitStats.map(i => stats[i]?.Id));
  const activeTypes = new Set(skill?.ActiveSkillTypes.map(i => types[i]?.Id));
  const rawStats = new Map();
  for (const [indices, values] of [
    [set?.ConstantStats, set?.ConstantStatsValues],
    [setLevel?.AdditionalStats, setLevel?.AdditionalStatsValues],
  ]) {
    indices?.forEach((i, n) => {
      const id = stats[i]?.Id;
      if (id && Number.isFinite(values?.[n])) rawStats.set(id, (rawStats.get(id) ?? 0) + values[n]);
    });
  }

  const attack = activeTypes.has("Attack");
  const spell = activeTypes.has("Spell");
  const spellHit = spell && skillSetLevels?.length === 1 && setLevel ? readSpellHit(set, setLevel) : undefined;
  const melee = activeTypes.has("Melee") && !override?.bowAttack;
  const tags = [
    attack && "Attack", spell && "Spell", melee && "Melee",
    (flags.has("base_is_projectile") || (!melee && activeTypes.has("Projectile"))) && "Projectile",
    (activeTypes.has("Area") || flags.has("is_area_damage")) && "Area",
    activeTypes.has("Movement") && "Movement",
    ...damageTypes.filter(type => activeTypes.has(type) || setLevel?.FloatStats.some(i =>
      stats[i]?.Id === `spell_minimum_base_${type.toLowerCase()}_damage`)),
    ...(override?.tags ?? []),
  ].filter(Boolean);
  const metrics = {};
  if (spell && effect.CastTime > 0 && (!tags.includes("Movement") || linkedDamage[effect.Id])) metrics.castMs = effect.CastTime;
  if (attack && level?.AttackTime > 0) metrics.attackMs = level.AttackTime;
  if (attack && (flags.has("cast_time_overrides_attack_duration") || override?.useActionTime) && effect.CastTime > 0) {
    metrics.attackMs = effect.CastTime;
  }
  if (override?.minimumActionMs) metrics.minimumActionMs = override.minimumActionMs;
  if (level?.Cooldown > 0) metrics.cooldownMs = level.Cooldown;
  if (level?.StoredUses > 1) metrics.storedUses = level.StoredUses;
  if (attack && setLevel?.BaseMultiplier) metrics.attackDamagePercent = 100 + setLevel.BaseMultiplier / 100;
  const poisonChance = (rawStats.get("base_chance_to_poison_on_hit_%") ?? 0)
    + (attack ? rawStats.get("chance_to_poison_on_hit_with_attacks_%") ?? 0 : 0)
    + (spell ? rawStats.get("spells_chance_to_poison_on_hit_%") ?? 0 : 0);
  if (poisonChance || flags.has("global_poison_on_hit")) metrics.poisonChance = flags.has("global_poison_on_hit") ? 100 : poisonChance;
  if (flags.has("poison_duration_is_skill_duration")) metrics.poisonUsesDuration = true;
  if (flags.has("base_fire_damage_can_poison")) metrics.firePoisons = true;
  if (flags.has("base_chaos_damage_can_ignite")) metrics.chaosIgnites = true;
  if (flags.has("always_ignite")) metrics.alwaysIgnite = true;
  if (flags.has("never_ignite")) metrics.neverIgnite = true;
  if (activeTypes.has("Strike") && melee) metrics.strike = true;
  if (activeTypes.has("Grenade") || flags.has("base_projectiles_cannot_pierce")) metrics.noPierce = true;
  for (const [id, field] of Object.entries(statFields)) {
    const value = rawStats.get(id);
    if (value) metrics[field] = value;
  }
  const chains = rawStats.get("number_of_chains");
  if (chains > 0) {
    // Some ballistic skills spend these on terrain bounces. Enemy-to-enemy hits are a separate case.
    const bounces = rawStats.has("ballistic_bounce_behavior_variation")
      || flags.has("ballistic_projectiles_always_bounce") || flags.has("display_projectiles_chain_when_impacting_ground");
    if (bounces) metrics.projectileBounces = chains;
    else if (!flags.has("base_projectiles_cannot_chain")) metrics.projectileChains = chains;
  }
  const conversion = [];
  for (const [id, value] of rawStats) {
    const match = /^active_skill_base_(physical|fire|cold|lightning|chaos)_damage_%_to_convert_to_(physical|fire|cold|lightning|chaos)$/.exec(id);
    if (match && value > 0) conversion.push({ from: match[1], to: match[2], percent: value });
  }
  if (!name && !tags.length && !spellHit && !Object.keys(metrics).length) return;

  // Keep unnamed effects for viability. Only named or reviewed effects get skill cards.
  return {
    ...(name && { name }), tags: [...new Set(tags)],
    ...(override?.featured && { featured: true }),
    ...(override?.bossAdditionalContactsUnverified && { bossAdditionalContactsUnverified: true }),
    ...(override?.unverifiedCadence && { unverifiedCadence: true }),
    ...(override?.repeatRateUnverified && { repeatRateUnverified: true }),
    ...((override?.onDeath || /OnDeath|Death(?:$|Explosion|Explode|Mortar|Ground|Spike)|Suicide/i.test(effect.Id)) && { onDeath: true }),
    ...((override?.secondaryAction || skill?.Id === "effect_driven_spell" || activeTypes.has("Triggered")
      || flags.has("monster_skill_triggered_by_geal")
      || (activeTypes.has("Triggerable") && effect.Animation === null && !level?.Cooldown)) && { secondaryAction: true }),
    ...(flags.has("base_deal_no_damage") && { noDirectDamage: true }),
    ...(activeTypes.has("Damage") && { directDamage: true }),
    ...(skill?.Id === "monster_spark" && { monsterSpark: true }),
    ...((skill?.Id === "suicide_explosion" || override?.endsSummon) && { endsSummon: true }),
    ...(flags.has("projectiles_nova") && { projectileNova: true }),
    ...(flags.has("always_pierce") && { projectileAlwaysPierces: true }),
    ...(!melee && activeTypes.has("RangedAttack") && { rangedAttack: true }),
    ...(attack && (skill?.Id === "melee" || override?.attackHit) && { attackHit: true }),
    ...(spellHit && { spellHit }),
    ...(flags.has("action_attack_or_cast_time_uses_animation_length") && metrics.castMs && { animationTiming: true }),
    ...(conversion.length && { conversion }),
    ...metrics,
  };
}

function physicalLeech(monster) {
  for (const idx of new Set([...monster.Mods, ...monster.Mods2])) {
    const mod = mods[idx];
    if (!mod) continue;
    for (let i = 1; i <= 8; i++) {
      if (stats[mod[`Stat${i}`]]?.Id !== "base_life_leech_from_physical_attack_damage_permyriad") continue;
      const [min, max] = mod[`Stat${i}Value`];
      if (min === max && min > 0) return min / 100;
    }
  }
}

const skills = new Map();
const kits = new Map();
for (const entry of catalog.entries) {
  const id = (entry.spectreId ?? entry.monsterId).toLowerCase();
  const monster = monsters.get(id);
  if (!monster) throw new Error(`No summoned monster row for ${id}`);
  const effectIds = [];
  for (const idx of new Set(monster.GrantedEffects)) {
    const effectId = effects[idx]?.Id;
    if (!effectId) throw new Error(`Unknown granted effect ${idx} for ${id}`);
    if (!skills.has(effectId)) skills.set(effectId, buildSkill(idx));
    if (skills.get(effectId)) effectIds.push(effectId);
  }
  const physicalAttackLifeLeechPercent = physicalLeech(monster);
  const monsterTags = new Set(monster.Tags.map(idx => tags[idx]?.Id));
  const actionFile = monster.ACTFiles[0]?.toLowerCase();
  const combo = comboAnimations[actionFile];
  let animationCombo;
  if (combo && effectIds.includes(combo[0])) {
    const [effectId, animations] = combo;
    const effect = effects.find(row => row.Id === effectId);
    const statSetIds = [effect.StatSet, ...effect.AdditionalStatSets];
    const hits = animations.map(contacts => contacts.map(slot => {
      const level = setLevels.get(statSetIds[slot])?.find(row => row.GemLevel === 1);
      if (!level) throw new Error(`Missing damage stat set ${slot} for ${effectId}`);
      return 1 + level.BaseMultiplier / 10_000;
    }));
    animationCombo = { effectId, hits };
  }
  const detonationMelee = actionFile === "metadata/monsters/drudgeminers/drudgebedrockblaster.act"
    && effectIds.includes("GSDrudgeMinerExplode");
  const linkedEffects = Object.fromEntries(Object.entries(linkedDamage)
    .filter(([action, damage]) => effectIds.includes(action) && effectIds.includes(damage)));
  const animationCastMs = Object.fromEntries(Object.entries(animationCasts[actionFile] ?? {})
    .filter(([effect]) => effectIds.includes(effect)));
  const animationCastChoicesMs = Object.fromEntries(Object.entries(variableAnimationCasts[actionFile] ?? {})
    .filter(([effect]) => effectIds.includes(effect)));
  for (const [id, lengths] of Object.entries(animationCastChoicesMs)) {
    if (animationCombo?.effectId === id && animationCombo.hits.length !== lengths.length) {
      throw new Error(`Animation timing and contact counts disagree for ${id}`);
    }
    animationCastMs[id] = lengths.reduce((sum, ms) => sum + ms, 0) / lengths.length;
  }
  kits.set(id, {
    effectIds,
    ...(animationCombo && { animationCombo }),
    ...(Object.keys(animationCastMs).length && { animationCastMs }),
    ...(Object.keys(animationCastChoicesMs).length && { animationCastChoicesMs }),
    ...(detonationMelee && { detonationMelee: true }),
    ...(Object.keys(linkedEffects).length && { linkedEffects }),
    ...(monsterTags.has("allows_additional_projectiles") && { additionalProjectilesAllowed: true }),
    ...(monsterTags.has("allows_inc_aoe") && { increasedAreaAllowed: true }),
    ...(physicalAttackLifeLeechPercent && { physicalAttackLifeLeechPercent }),
  });
}

// Compact each keyed row while keeping snapshot diffs readable.
const rows = entries => [...entries].filter(([, value]) => value).sort(([a], [b]) => a.localeCompare(b))
  .map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(",\n");
const snapshot = `{
  "gameVersion": ${JSON.stringify(gameVersion)},
  "steamBuild": ${Number(steamBuild)},
  "spellBaseEffectiveness": ${spellBaseEffectiveness},
  "attackDamageByLevel": ${JSON.stringify(attackDamageByLevel)},
  "ailmentThresholdByLevel": ${JSON.stringify(ailmentThresholdByLevel)},
  "shock": ${JSON.stringify(shock)},
  "ailments": ${JSON.stringify(ailments)},
  "supports": ${JSON.stringify(supports)},
  "skills": {
${rows(skills)}
  },
  "kits": {
${rows(kits)}
  }
}\n`;
writeFileSync(new URL("../data/spectre-skills.json", import.meta.url), snapshot);
const extractedSkills = [...skills.values()].filter(Boolean);
console.log(`Matched ${kits.size} spectre variants and ${extractedSkills.length} skill effects (${extractedSkills.filter(skill => skill.name).length} named).`);
