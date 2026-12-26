// Run after build-spectre-skills. Use the same Steam installation, PoE2 DAT
// schema and pathofexile-dat dist directory as the local extraction tools.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { readInstalledSteamBuild } from "../src/extract/steamBuild.ts";

const [dist, schemaPath] = process.argv.slice(2);
if (!schemaPath) throw Error("Usage: node --import tsx scripts/build-spectre-clear.mjs <pathofexile-dat/dist> <schema.json>");
const read = file => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const { skills, gameVersion, steamBuild } = read(new URL("../data/spectre-skills.json", import.meta.url));
const installed = readInstalledSteamBuild();
assert.equal(installed.buildId, steamBuild, "Rebuild the skill snapshot for the installed client first");
const schema = read(schemaPath);
const load = name => import(new URL(name + ".js", pathToFileURL(resolve(dist) + sep)));
const { FileLoader, CachingBundleLoader, SteamBundleLoader } = await load("cli/bundle-loaders");
const { readDatFile } = await load("dat/dat-file");
const { getHeaderLength } = await load("dat/header");
const { exportAllRows } = await load("cli/export-tables");
const loader = await FileLoader.create(new CachingBundleLoader(new SteamBundleLoader(installed.installPath)));

// Two keys have no schema labels. Require the expected column types and exact
// row length, and resolve only unambiguous matches within the active skill family.
async function table(name, fields) {
  const path = name.toLowerCase() + ".datc64";
  const dat = readDatFile(".datc64", await loader.tryGetFileContents("data/balance/" + path)
    ?? await loader.getFileContents("data/" + path));
  const layout = schema.tables.find(t => t.name === name && (t.validFor & 2));
  let offset = 0;
  const headers = layout.columns.map((col, i) => {
    const t = col.type;
    const header = { name: col.name ?? i, offset, type: {
      array: col.array, interval: col.interval,
      integer: /^[ui](16|32)$/.test(t) ? { unsigned: t[0] === "u", size: Number(t.slice(1)) / 8 }
        : t === "enumrow" ? { unsigned: false, size: 4 } : undefined,
      decimal: t === "f32" ? { size: 4 } : undefined,
      string: t === "string" ? {} : undefined, boolean: t === "bool" ? {} : undefined,
      key: t === "row" || t === "foreignrow" ? { foreign: t === "foreignrow" } : undefined,
    }};
    offset += getHeaderLength(header, dat);
    return header;
  });
  assert.equal(offset, dat.rowLength, name + " schema mismatch");
  return exportAllRows(fields.map(key => {
    const header = headers.find(h => h.name === key);
    assert.ok(header, name + " missing column " + key);
    if (typeof key === "number") assert.equal(layout.columns[key].type, "i32");
    return header;
  }), dat);
}

function unique(rows, key) {
  const index = new Map();
  for (const row of rows) index.set(row[key], index.has(row[key]) ? undefined : row);
  return index;
}
const projectiles = await table("Projectiles", ["ProjectileSpeed", "UseTargetLocation"]);
const links = name => table(name, ["Id", "Projectile"]).then(rows => unique(rows, "Id"));
const spells = await links("MonsterProjectileSpell");
const weapons = await links("MonsterProjectileAttack");
const mortars = await links("MonsterMortar");
const geometry = await links("GeometryProjectiles");
const families = {
  monster_projectile_spell: spells, monster_projectile_weapon: weapons, monster_projectile_weapon_no_los: weapons,
  monster_mortar: mortars, monster_mortar_attack: mortars,
  geometry_projectiles_spell: geometry, geometry_projectiles_attack: geometry,
};
const art = await table("ProjectilesArtVariations", ["Id", "Variant", "Projectiles", "Stat"]);
const sparks = unique(art.filter(a => a.Id === "spark" && a.Stat == null), "Variant");
const effects = unique(await table("EffectDrivenSkill", [0, "Animation"]), 0);
const animations = await table("MiscAnimated", ["AOFile"]);
const granted = unique(await table("GrantedEffects", ["Id", "SkillID", "ActiveSkill", "StatSet", 22]), "Id");
const active = await table("ActiveSkills", ["Id"]);
const sets = await table("GrantedEffectStatSets", ["ConstantStats", "ConstantStatsValues", "ImplicitStats"]);
const stats = await table("Stats", ["Id"]);

async function impactTime(effect) {
  const times = new Set();
  for (const id of effect?.Animation ?? []) {
    const path = animations[id]?.AOFile;
    const raw = path && await loader.tryGetFileContents(path.toLowerCase());
    if (!raw) return;
    const text = Buffer.from(raw).toString("utf16le").split(/^\s*client\s*\{/im)[0];
    const blocks = [...text.matchAll(/\bEffectDrivenEvent\s*\{([^{}]*)\}/g)];
    if (!blocks.length) return;
    for (const [, block] of blocks) {
      const events = [...block.matchAll(/^\s*time\s*=\s*([\d.]+)/gm)];
      if (!events.length) return;
      for (const [, seconds] of events) times.add(Math.round(Number(seconds) * 1000));
    }
  }
  // Multiple clips with the same impact time do not imply multiple hits.
  if (times.size === 1) return [...times][0];
}

const entries = {};
for (const [id, skill] of Object.entries(skills)) {
  const grant = granted.get(id);
  if (!grant) continue;
  const kind = active[grant.ActiveSkill]?.Id;
  const set = sets[grant.StatSet];
  if (!set) continue;
  const implicit = set.ImplicitStats.map(i => stats[i].Id);
  const constant = key => set.ConstantStatsValues[set.ConstantStats.findIndex(i => stats[i].Id === key)];
  const entry = {};
  if (skill.tags.includes("Projectile")) {
    let ref = families[kind]?.get(grant.SkillID)?.Projectile;
    if (kind === "monster_spark") {
      const variants = sparks.get(grant[22])?.Projectiles;
      if (variants?.length === 1) ref = variants[0];
    }
    const speed = projectiles[ref]?.ProjectileSpeed;
    if (speed > 0) entry.speed = speed;
    // An arc alone does not establish a fixed landing point. Some thrown
    // weapons use ballistic angles but collide along their path.
    const ballistic = families[kind] === mortars || implicit.some(s => s.startsWith("projectile_ballistic_angle_"))
      || constant("projectile_ballistic_angle_override");
    if (ballistic && projectiles[ref]?.UseTargetLocation) entry.ballisticTarget = true;
    const lifetime = constant("projectile_maximum_duration_override_ms");
    if (lifetime > 0) entry.lifetimeMs = lifetime;
  }
  if (kind === "effect_driven_spell" || kind === "effect_driven_attack") {
    const ms = await impactTime(effects.get(grant.SkillID));
    if (ms > 0) entry.impactMs = ms;
  }
  if (Object.keys(entry).length) entries[id] = entry;
}
const speeds = Object.values(entries).map(e => e.speed).filter(Boolean).sort((a, b) => a - b);
assert.ok(speeds.length, "No projectile speeds found");
const median = (speeds[Math.floor((speeds.length - 1) / 2)] + speeds[Math.floor(speeds.length / 2)]) / 2;
const rows = Object.entries(entries).map(([id, e]) => "    " + JSON.stringify(id) + ": " + JSON.stringify(e));
writeFileSync(new URL("../data/spectre-clear.json", import.meta.url),
  `{\n  "gameVersion": ${JSON.stringify(gameVersion)},\n  "steamBuild": ${steamBuild},\n  "median": ${median},\n  "entries": {\n${rows.join(",\n")}\n  }\n}\n`);
console.log(`${rows.length} skills with Clear evidence, ${speeds.length} speeds, median ${median}`);
