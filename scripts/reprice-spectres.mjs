import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function spectreSpiritFor1_0(experienceMultiplier) {
  if (!Number.isSafeInteger(experienceMultiplier) || experienceMultiplier < 0) {
    throw new Error(`Invalid MonsterVarieties.ExperienceMultiplier: ${experienceMultiplier}`);
  }

  // Steam build 27312575 uses single-precision arithmetic and truncates the
  // negative interpolation before applying it to the original base cost.
  const float = Math.fround;
  const progress = float(Math.min(1, Math.max(0, (experienceMultiplier - 100) / 80)));
  const discount = -Math.trunc(float(-35 + float(35 * progress)));
  const base = float(50 * float(float(experienceMultiplier / 100) ** 0.75));
  return Math.max(10, Math.floor(float(base * float((100 - discount) / 100))));
}

function main() {
  const [monsterPath, buildId] = process.argv.slice(2);
  const catalogPath = new URL("../data/spectres.json", import.meta.url);
  const catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
  if (!monsterPath || catalog.gameVersion !== "1.0.0" || Number(buildId) !== 27312575 || catalog.steamBuild !== Number(buildId)) {
    throw new Error("Usage for the audited 1.0.0 snapshot: node scripts/reprice-spectres.mjs <MonsterVarieties.json> 27312575");
  }

  const monsters = new Map(JSON.parse(readFileSync(monsterPath, "utf8")).map(row => [row.Id.toLowerCase(), row]));
  let repriced = 0;
  for (const entry of catalog.entries) {
    const id = entry.spectreId ?? entry.monsterId;
    const summon = monsters.get(id.toLowerCase());
    if (!summon || summon.LifeMultiplier !== entry.life || summon.DamageMultiplier !== entry.damage) {
      throw new Error(`Summon does not match the catalog snapshot: ${id}`);
    }
    const spirit = spectreSpiritFor1_0(summon.ExperienceMultiplier);
    if (spirit !== entry.spirit) repriced++;
    entry.spirit = spirit;
    delete entry.priorSpiritReference;
  }

  delete catalog.coverage.reservationStatus;
  writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + "\n");
  console.log(`Verified base Spirit for ${catalog.entries.length} Spectres. Updated ${repriced} costs.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
