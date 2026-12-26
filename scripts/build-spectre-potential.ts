// Run with node --import tsx scripts/build-spectre-potential.ts after a
// snapshot or scoring update. Only store winning masks and search counts.
import { writeFileSync } from "node:fs";
import { catalog } from "../src/monsters/spectreCatalog";
import { bestSupports, type SupportResult } from "../src/monsters/spectreSupportSearch";
import { supportKeys } from "../src/monsters/spectreSupports";
import { defaultMovementMode, defaultSpiritBudget } from "../src/monsters/spectreViability";
import { reservationEfficiencyPreset } from "../src/monsters/spectreSpirit";

const results: Record<string, number[]> = {};
const efficiencies = [reservationEfficiencyPreset, 0];
for (const reservationEfficiency of efficiencies) {
  const seen = new Map<string, SupportResult>();
  let count = 0, total = 0;
  const cfg = { budget: defaultSpiritBudget, movementMode: defaultMovementMode, types: 1, options: {}, reservationEfficiency };
  for (const e of catalog.entries) {
    const key = JSON.stringify([e.spirit, e.attackTimeMs, e.movementSpeed, e.life, e.damage, e.kit, e.evidence]);
    const result = seen.get(key) ?? bestSupports(e, cfg);
    seen.set(key, result);
    (results[e.id] ??= []).push(result.viability, result.clear, result.boss, result.tested);
    total += result.tested;
    if (++count % 100 === 0) console.log(reservationEfficiency, count, total);
  }
  if (Object.keys(results).length !== catalog.entries.length) throw new Error("Duplicate Spectre IDs");
  console.log(reservationEfficiency, count, total, "done");
}
const snapshot = {
  build: catalog.steamBuild, budget: defaultSpiritBudget, movement: defaultMovementMode,
  efficiencies, supportKeys,
};
const rows = Object.entries(results).map(([id, row]) => "    " + JSON.stringify(id) + ": " + JSON.stringify(row));
writeFileSync(new URL("../data/spectre-potential.json", import.meta.url),
  JSON.stringify(snapshot).slice(0, -1) + ',\n  "results": {\n' + rows.join(",\n") + "\n  }\n}\n");
