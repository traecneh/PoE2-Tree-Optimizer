import { ShieldCheck } from "lucide-react";
import type { Spectre } from "./spectreCatalog";
import type { MovementMode } from "./spectreEvidence";
import { alternateTimeShare, assumedActionRange, independentShotChance } from "./spectreClear";
import { movementScenario, scoreSpectre } from "./spectreViability";

const seconds = (ms: number) => (ms / 1000).toLocaleString("en", { maximumFractionDigits: 3 }) + " s";

function selectedActions(entry: Spectre) {
  const { clear, boss } = entry.viability.combat;
  const ids = [...clear.packs, boss].flatMap(scene => [scene.actionId, scene.openingActionId,
    ...scene.alternatives.map(a => a.actionId)]);
  return entry.kit?.combatSkills.filter(s => ids.includes(s.id)) ?? [];
}

export function scoreConfidence(entry: Spectre) {
  const { viability, evidence } = entry;
  if (viability.basis === "No supported hit") return { level: "Low",
    notes: ["No direct hit could be established. Only non-damage points contribute."] };
  if (viability.basis === "Base damage estimate") return { level: "Low", notes: [
    "The skill data does not establish a repeatable damaging action. Scores use one estimated basic attack.",
  ] };
  const actions = selectedActions(entry);
  const notes: string[] = [];
  if (entry.kit?.combatSkills.some(s => s.grenadeBlast && !s.onDeath)) {
    notes.push("One explosion per target per throw. Blast overlap and oil uptime depend on placement.");
  }
  if (entry.kit?.combatSkills.some(s => s.persistent)) {
    notes.push("Timed effects use one active application per target. No extra pod bursts or overlapping damage zones.");
  }
  const { packs } = viability.combat.clear;
  if (packs.some(p => p.impactDelay > 0)) notes.push("Delayed hits can miss as targets move or die. The chance is estimated from time to impact.");
  if (packs.some(p => p.recovered > 0)) notes.push("Overlapping shots may reach fresh targets while still in flight. Their actual paths are unknown.");
  if (packs.some(p => p.carriedCooldown)) notes.push("Long cooldowns reduce average uses across consecutive packs.");
  if (packs.some(p => p.alternatives.length)) notes.push(`Other repeatable attacks share ${alternateTimeShare * 100}% of regular attack time. Actual AI choices are unknown.`);
  if (packs.some(p => p.aimedVolley)) notes.push(`Each extra aimed projectile has an estimated ${independentShotChance * 100}% chance to take a separate path.`);
  const any = (test: (action: typeof actions[number]) => boolean | undefined) => actions.some(test);
  const inferred = any(s => s.evidence?.inferred);
  if (inferred) notes.push(any(s => !!s.evidence?.payload)
    ? "One inferred impact per parent cast. Wall hits and other triggers are excluded."
    : "The attack association is inferred from its weapon or animation data.");
  if (any(s => s.evidence?.uncertainTime)) notes.push("At least one action uses a nominal time because the exact clip is uncertain.");
  if (any(s => Boolean(s.sequenceMs))) notes.push("Basic attack timing averages the linked melee sequence. Interruptions can change the mix.");
  if (viability.combat.clear.packs.some(p => p.jump) || viability.combat.boss.jump) notes.push("The leap scenario assumes a valid approach. Actual leap frequency is unknown.");
  if (viability.combat.clear.packs.some(p => p.supports.includes("Phasing"))) notes.push("Phasing skips nearby enemies. The result depends on their distance from the Spectre.");
  if (entry.kit?.combatSkills.some(s => s.inferredImpact)) notes.push(entry.options?.followUp
    ? "Tentacle impact uses an inferred weapon hit. Alternating attacks are a scenario."
    : "Tentacle damage is unconfirmed. Try Corrupted Blood follow-up in Combat settings.");
  if (viability.combat.clear.ignite || viability.combat.boss.ignite) notes.push("Ignite uses a level 65 threshold and estimated Flammability buildup.");
  if (any(s => s.bossAdditionalContactsUnverified)) notes.push("Clear includes separate strikes. Bossing counts only the first confirmed opportunity.");
  if (any(s => s.evidence?.distributed)) notes.push("The volley splits across contact events. Bossing assumes one hit per volley.");
  if (any(s => s.animationCastChoicesMs !== undefined)) notes.push("The game files do not give the frequency of each cast animation.");
  if (any(s => !!s.evidence?.otherClip)) notes.push("The cast time and animation length differ. The skill has no instruction to use the full clip.");
  const reach = actions.find(s => s.evidence?.rangePercent);
  if (reach) notes.push((reach.name ?? "Spell") + " has a " + reach.evidence!.rangePercent
    + "% range modifier. " + (packs.some(p => p.limitedRange)
      ? `Clear estimates approach time from an assumed ${assumedActionRange} m base range.` : "Its base distance is unknown."));
  if (any(s => !!s.evidence?.radiusPercent && !s.areaRadiusDecimetres)) notes.push("A radius modifier lacks a base area.");
  if (evidence?.unchecked) notes.push(evidence.unchecked === 1 ? "One potential hit lacks damage or timing data."
    : evidence.unchecked + " potential hits lack damage or timing data.");
  if (evidence?.run || evidence?.walk) notes.push("Stance uptime is unknown. Each comparison keeps the same attacks.");
  else if (evidence?.stanceGap) notes.push("A stance modifier has no confirmed travel animation. Base speed is used.");
  if (entry.kit?.combatSkills.some(s => s.unverifiedCadence || s.repeatRateUnverified || s.projectileNova && s.monsterSpark))
    notes.push("Bossing excludes actions with an unknown repeat rate.");
  if (!notes.length) return { level: "High", notes: ["The selected actions have damage and timing data. Actual hit rates still depend on targeting and positioning."] };
  return { level: inferred || !actions.length ? "Low" : "Medium", notes };
}

export function ScoringEvidence({ entry }: { entry: Spectre }) {
  const { evidence, viability, kit } = entry;
  const { level, notes } = scoreConfidence(entry);
  const rate = (candidate: Spectre) => scoreSpectre(candidate, viability.budget, { reservationEfficiency: viability.reservationEfficiency });
  const selectedMode = movementScenario(entry).mode;
  const rows = (["base", "run", "walk"] as MovementMode[]).flatMap(mode => {
    const stance = mode === "base" ? undefined : evidence?.[mode];
    if (mode !== "base" && !stance) return [];
    const speed = stance?.speed ?? entry.movementSpeed;
    const label = mode === "base" ? "Base" : mode === "run" ? "Faster" : "Slower";
    const active = mode === selectedMode;
    return [{ label: label + " · " + speed, active, score: active ? viability : rate({ ...entry, movementMode: mode }),
      note: !stance ? "" : stance.transitionMs === undefined ? "Switch time unknown" :
        stance.transitionMs === 0 ? "Starting stance" : seconds(stance.transitionMs) + " to switch" }];
  });
  const idealClear = !entry.options?.idealClear;
  rows.push({ label: idealClear ? "Ideal Clear" : "Practical Clear", note: "Same movement and supports", active: false,
    score: rate({ ...entry, options: { ...entry.options, idealClear } }) });
  if (kit?.combatSkills.some(s => s.castMs && (s.evidence?.otherClip ?? 0) > s.castMs && !s.animationCastMs)) {
    const fullClip = !entry.options?.fullClip;
    const score = rate({ ...entry, options: { ...entry.options, fullClip } });
    const skill = [...selectedActions(entry), ...selectedActions({ ...entry, viability: score })]
      .find(s => s.castMs && (s.evidence?.otherClip ?? 0) > s.castMs && !s.animationCastMs);
    if (skill) rows.push({ label: entry.options?.idealClear ? (fullClip ? "Longer animations" : "Skill cast time")
      : (fullClip ? "Bossing · longer clip" : "Bossing · cast time"),
      note: (skill.name ?? "Cast") + " · " + seconds(fullClip ? skill.evidence!.otherClip! : skill.castMs!),
      active: false, score });
  }
  if (entry.options && Object.entries(entry.options).some(([key, on]) => key !== "idealClear" && on)) {
    rows.push({ label: "Default combat", note: "Same movement and Spirit", active: false,
      score: rate({ ...entry, options: undefined }) });
  }
  return <section className="monsters-evidence" data-confidence={level}>
    <div>
      <h3><ShieldCheck size={16} aria-hidden="true" /> Score confidence <span>{level}</span></h3>
      {notes.map(note => <p key={note}>{note}</p>)}
    </div>
    {rows.length > 1 && <div className="monsters-scenarios">
      <table>
        <caption>Score comparison · {entry.options?.idealClear ? "Ideal" : "Practical"} Clear</caption>
        <thead><tr><th scope="col">Assumption</th><th scope="col">Clear</th><th scope="col">Bossing</th><th scope="col">Overall</th></tr></thead>
        <tbody>{rows.map(({ label, active, score, note }) => <tr key={label + note} aria-current={active || undefined}>
          <th scope="row">{label}{note && <small>{note}</small>}</th>
          <td>{score.combat.clear.score}</td><td>{score.combat.boss.score}</td><td>{score.score}</td>
        </tr>)}</tbody>
      </table>
      <p>Highlighted scores determine rank. Other rows are estimates.</p>
    </div>}
  </section>;
}
