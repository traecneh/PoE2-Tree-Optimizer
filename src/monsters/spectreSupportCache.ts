import snapshot from "../../data/spectre-potential.json";
import type { Spectre } from "./spectreCatalog";
import { spectreSpiritCost } from "./spectreSpirit";
import { scoreSpectre } from "./spectreViability";
import { skillDataVersion } from "./spectreSkills";
import { supportKeys, supportOptions } from "./spectreSupports";
import type { SupportGoal, SupportResult, SupportSearch } from "./spectreSupportSearch";

const presets: Record<string, number[]> = snapshot.results;
const compatible = snapshot.build === skillDataVersion.steamBuild && snapshot.supportKeys.join() === supportKeys.join();

export function copiesFor(entry: Pick<Spectre, "spirit">, cfg: SupportSearch) {
  return Math.floor(cfg.budget / spectreSpiritCost(entry.spirit, cfg.reservationEfficiency));
}

export function presetSupports(entry: Spectre, cfg: SupportSearch): SupportResult | undefined {
  const copies = copiesFor(entry, cfg);
  if (!copies || (entry.evidence?.noHit && !entry.kit?.combatSkills.some(s => s.persistent))) return { viability: 0, clear: 0, boss: 0, tested: 0 };
  const row = presets[entry.id];
  if (!compatible || !row || cfg.types !== 1 || cfg.movementMode !== snapshot.movement || Object.values(cfg.options).some(Boolean)) return;
  // Delivery depends on the whole copies that fit, not unused Spirit.
  const index = snapshot.efficiencies.findIndex(e => Math.floor(snapshot.budget / spectreSpiritCost(entry.spirit, e)) === copies);
  if (index < 0 || !row[index * 4 + 3]) return;
  const [viability, clear, boss, tested] = row.slice(index * 4, index * 4 + 4);
  return { viability, clear, boss, tested };
}

export function applySupportResult(entry: Spectre, cfg: SupportSearch, result: SupportResult, goal: SupportGoal): Spectre {
  const mask = result[goal];
  const candidate = { ...entry, movementMode: cfg.movementMode, options: supportOptions(mask, cfg.types, cfg.options) };
  const viability = scoreSpectre(candidate, cfg.budget, cfg);
  return { ...candidate, viability, potential: { mask, tested: result.tested, goal } };
}
