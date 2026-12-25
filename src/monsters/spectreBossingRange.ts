import type { Spectre } from "./spectreCatalog";
import { bossWindowSeconds, scoreSpectre } from "./spectreViability";

type HitScenario = { spectre: Spectre; assumption?: string; unverified?: boolean };
type ScoreScenario = { score: number; assumption: string; unverified?: boolean };

function hitScenarios(spectre: Spectre): HitScenario[] {
  const kit = spectre.kit;
  if (!kit) return [{ spectre }];

  const combo = kit.animationCombo;
  const comboSkill = kit.combatSkills.find(skill => skill.id === combo?.effectId);
  const firstContact = comboSkill?.bossAdditionalContactsUnverified;
  const scenarios: HitScenario[] = [{
    spectre,
    assumption: firstContact ? "Average clip length, one hit" : combo ? "Full combo lands" : undefined,
  }];
  for (const skill of kit.combatSkills) {
    const name = skill.name ?? "Projectile";
    const choices = skill.animationCastChoicesMs ?? [];
    for (const [index, ms] of choices.entries()) {
      const contacts = combo?.effectId === skill.id ? combo.hits[index] : undefined;
      const overrides = { ...skill, animationCastMs: ms };
      const label = `${name} · ${ms / 1000} s clip`;
      const cast = {
        ...kit,
        animationCombo: contacts ? { effectId: skill.id, hits: [contacts] } : combo,
      };
      const withSkill = (replacement: typeof skill) => ({
        ...spectre,
        kit: { ...cast, combatSkills: kit.combatSkills.map(action => action.id === skill.id ? replacement : action) },
      });
      scenarios.push({ spectre: withSkill(overrides), assumption: skill.bossAdditionalContactsUnverified ? `${label} · 1 hit` : label });
      if (skill.bossAdditionalContactsUnverified && contacts && contacts.length > 1) {
        scenarios.push({
          spectre: withSkill({ ...overrides, bossAdditionalContactsUnverified: false }),
          assumption: `${label} · ${contacts.length} hits (unverified)`,
          unverified: true,
        });
      }
    }
  }

  if (comboSkill && !firstContact && combo?.hits.some(hits => hits.length > 1)) {
    scenarios.push({
      spectre: {
        ...spectre,
        kit: { ...kit, combatSkills: kit.combatSkills.map(skill => skill === comboSkill
          ? { ...skill, bossAdditionalContactsUnverified: true } : skill) },
      },
      assumption: "First combo hit lands",
    });
  }
  for (const action of kit.combatSkills) {
    if (!action.bossAdditionalContactsUnverified || !action.animationHits?.some(h => h.length > 1)) continue;
    scenarios.push({
      spectre: { ...spectre, kit: { ...kit, combatSkills: kit.combatSkills.map(skill => skill === action
        ? { ...skill, bossAdditionalContactsUnverified: false } : skill) } },
      assumption: (action.name ?? "Attack") + " · all contact windows hit (unverified)",
      unverified: true,
    });
  }
  return scenarios;
}

export function bossingScoreRange(spectre: Spectre) {
  const { budget, copies, reservationEfficiency, combat: { boss } } = spectre.viability;
  if (!copies) return { min: boss.score, max: boss.score, scenarios: [] };

  const results = hitScenarios(spectre).flatMap(variant => {
    const current = variant.spectre === spectre ? boss : scoreSpectre(variant.spectre, budget, { reservationEfficiency }).combat.boss;
    const label = (cadence?: string) => [variant.assumption, cadence].filter(Boolean).join(" · ");
    if (!variant.spectre.kit?.combatSkills.some(skill => !skill.onDeath && skill.cooldownMs)) {
      return [{ score: current.score, assumption: label(), unverified: variant.unverified }];
    }

    const sustained = (burstUse: number) => scoreSpectre(variant.spectre, budget, {
      reservationEfficiency,
      bossCadence: { windowSeconds: Infinity, burstUse },
    }).combat.boss;
    const full = sustained(1);
    const mainOnly = sustained(0);
    const slower = sustained(0.5);
    if ([full, mainOnly, slower].every(result => result.score === current.score)) {
      return [{ score: current.score, assumption: label(), unverified: variant.unverified }];
    }
    const burst = full.openingSkill ?? current.openingSkill ?? slower.openingSkill;
    const windowLabel = current.openingSkill ? `${current.openingSkill} in ${bossWindowSeconds} s window`
      : `${current.skill} in ${bossWindowSeconds} s window`;
    return [
      { score: mainOnly.score, assumption: label(burst ? `Skip ${burst}` : `Sustained ${mainOnly.skill}`) },
      { score: full.score, assumption: label(full.openingSkill ? `${full.openingSkill} on cooldown` : `Sustained ${full.skill}`) },
      { score: slower.score, assumption: label(slower.openingSkill ? `${slower.openingSkill} every other cooldown` : `Skip ${burst ?? "optional casts"}`) },
      { score: current.score, assumption: label(windowLabel) },
    ].map(result => ({ ...result, unverified: variant.unverified }));
  });
  const min = Math.min(...results.map(result => result.score));
  const max = Math.max(...results.map(result => result.score));
  if (min === max) return { min, max, scenarios: [] };

  const highWithoutUnverifiedHits = Math.max(...results.filter(result => !result.unverified).map(result => result.score));
  const scenarios: ScoreScenario[] = [...new Set([min, highWithoutUnverifiedHits, max])].map(score =>
    results.find(result => result.score === score && !result.unverified) ?? results.find(result => result.score === score)!);
  return { min, max, scenarios };
}
