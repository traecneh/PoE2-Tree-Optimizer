import { useEffect, useState } from "react";
import { catalog, type Spectre } from "./spectreCatalog";
import type { SupportConditions } from "./spectreEffects";
import type { PotentialRequest, PotentialResponse } from "./spectrePotential.worker";
import { autoSupportRules as rules, supportRules } from "./spectreSkills";
import { applySupportResult } from "./spectreSupportCache";
import { hasExecuteHit, type SupportSearch } from "./spectreSupportSearch";
import { legionStats, supportList, supportPool } from "./spectreSupports";
import { defaultMovementMode, viabilityLevel } from "./spectreViability";

const { legion, tecrod, impale, execute, souls } = rules;
const percent = (fraction: number) => Math.round(fraction * 100) + "%";

export function ConditionalSearch({ entry, goalLabel }: { entry: Spectre; goalLabel: string }) {
  const [conditions, setConditions] = useState<SupportConditions>({});
  const [result, setResult] = useState<Spectre | "error">();
  const [open, setOpen] = useState(false);
  const selected = Object.values(conditions).some(Boolean);
  const v = entry.viability;
  const goal = entry.potential!.goal;
  const hitsOnly = entry.options?.hitsOnly;
  const skills = entry.kit?.combatSkills.filter(s => !s.onDeath && !s.noDirectDamage) ?? [];
  const attack = skills.some(s => s.tags.includes("Attack") && (s.attackHit || (s.attackDamagePercent ?? 0) > 0));
  const grenade = entry.kit?.additionalProjectilesAllowed && skills.some(s => s.grenadeBlast);
  const hasHit = skills.some(s => hasExecuteHit(s) && (!s.inferredImpact || entry.options?.followUp));
  const low = (conditions.selfLow ? 1 : 0) + (conditions.targetLow ? 2 : 0);
  const life = legionStats(entry.life, viabilityLevel);

  useEffect(() => {
    if (!open || !selected) return;
    const config: SupportSearch = {
      budget: v.budget, reservationEfficiency: v.reservationEfficiency, types: entry.options?.types ?? 1,
      movementMode: entry.movementMode ?? defaultMovementMode, options: { ...entry.options, conditions },
    };
    const index = catalog.entries.findIndex(e => e.id === entry.id);
    const worker = new Worker(new URL("./spectrePotential.worker.ts", import.meta.url), { type: "module" });
    worker.onerror = () => setResult("error");
    worker.onmessage = ({ data }: MessageEvent<PotentialResponse>) => {
      setResult(data.result.tested ? applySupportResult(entry, config, data.result, goal) : "error");
    };
    worker.postMessage({ config, indices: [index] } satisfies PotentialRequest);
    return () => worker.terminate();
  }, [conditions, entry, goal, open, selected, v]);

  function change(patch?: SupportConditions) {
    setResult(undefined);
    setConditions(patch ? { ...conditions, ...patch } : {});
  }

  const score = result && result !== "error" ? result.viability : undefined;
  return <details className="potential-method potential-conditions" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Compare conditional supports</summary>
    <p>Pin gems for this Spectre and optimize the remaining sockets for {goalLabel}. This comparison leaves the ranking unchanged.</p>
    <div className="condition-grid">
      {attack && !hitsOnly && <label>
        <span>Impale · outside attacks per second
          <select value={conditions.extractionRate ?? 0} onChange={e => change({ extractionRate: Number(e.target.value) })}>
            {[0, 1, 2, 5, 10, 20].map(rate => <option key={rate} value={rate}>{rate || "Off"}</option>)}
          </select>
        </span>
        Boss only. Each eligible outside attack extracts one stored hit at {percent(impale.stored)} of physical damage.
        Applying hits cannot extract. No helper damage is included.
      </label>}
      {grenade && <label>
        <span>Multishot II · boss explosions per throw
          <select value={conditions.grenadeHits ?? 0} onChange={e => change({ grenadeHits: Number(e.target.value) })}>
            {Array.from({length: supportRules.projectiles + 2}, (_, i) =>
              <option key={i} value={i}>{i ? i === 1 ? "1" : i + " · hypothetical" : "Auto"}</option>)}
          </select>
        </span>
        The ranking assumes one. Extra explosions depend on where grenades land.
      </label>}
      {!hitsOnly && <label>
        <span><input type="checkbox" checked={!!conditions.legionActive}
          onChange={e => change({ legionActive: e.target.checked })} />Infernal Legion II · Ignite in range</span>
        Assume {percent(legion.threshold)} Flammability. Movement and attack range limit contact within {legion.radius} m
        to at most one target per copy.
        At level {viabilityLevel}, {life.life.toLocaleString("en")} estimated base life gives {life.ignite.toFixed(1)} base Ignite damage/s.
        One Ignite per target. Self-burn costs {percent(legion.selfPerSecond)} of life/s before mitigation, with +{legion.fireResistance}% fire resistance.
        Assumes survival through the encounter.
      </label>}
      <label>
        <span><input type="checkbox" checked={!!conditions.undying}
          onChange={e => change({ undying: e.target.checked, souls: 0 })} />Tecrod’s Revenge · already undying</span>
        Assume all copies took fatal damage just before combat. +{percent(tecrod.speed)} attack and cast speed for {tecrod.duration} s.
        This snapshot covers the active window only.
      </label>
      {conditions.undying && <label>
        <span>Soul Eater · souls held
          <select aria-label="Souls held" value={conditions.souls ?? 0} onChange={e => change({ souls: Number(e.target.value) })}>
            {[0, 5, 10, 20, 30, 40, souls.limit].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </span>
        +{percent((conditions.souls ?? 0) * souls.speed)} skill speed per Spectre. Assumes the same stacks for Clear and Bossing.
        Use zero against a lone boss without prior kills.
      </label>}
      {hasHit && <label>
        <span>Execute III · Low Life
          <select aria-label="Execute III Low Life" value={low} onChange={e => change({
            selfLow: Boolean(Number(e.target.value) & 1), targetLow: Boolean(Number(e.target.value) & 2),
          })}>
            <option value="0">Off</option>
            <option value="1">Spectre</option>
            <option value="2">Enemy</option>
            <option value="3">Both</option>
          </select>
        </span>
        At {percent(execute.lowLife)} life or less, model {execute.self}% more hit damage for the Spectre and {execute.target}% more
        against the enemy. Both multiply to {((1 + execute.self / 100) * (1 + execute.target / 100)).toFixed(2)}×.
        Counting an undying Spectre as Low Life is an assumption.
      </label>}
    </div>
    {selected && <div className="potential-gems"><button type="button" onClick={() => change()}>Reset comparison</button></div>}
    {selected && <div role="status">
      {score && result && result !== "error" ? <>
        <p>Conditional result
          <strong>Clear {v.combat.clear.score} → {score.combat.clear.score}</strong>
          <strong>Bossing {v.combat.boss.score} → {score.combat.boss.score}</strong>
          <strong>Overall {v.score} → {score.score}</strong>
        </p>
        <div className="potential-gems">{supportList(result.potential!.mask).map(k => <span key={k}>{supportPool[k][0]}</span>)}</div>
        {score.combat.legionContact && <p>Estimated Legion contact · Clear {percent(score.combat.legionContact.clear)}
          {" "}· Bossing {percent(score.combat.legionContact.boss)}</p>}
        {conditions.extractionRate ? <p>Estimated Impale share of boss output · {percent(score.combat.boss.impale *
          (1 + score.combat.boss.shockBonus) / (score.combat.boss.output || 1))}</p> : null}
      </> : result === "error" ? "Could not evaluate this combination. Reset to try again." : "Checking combinations…"}
    </div>}
  </details>;
}
