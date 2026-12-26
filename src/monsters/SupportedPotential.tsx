import { useState } from "react";
import { Copy, Sparkles } from "lucide-react";
import type { Spectre } from "./spectreCatalog";
import { scoreSpectre } from "./spectreViability";
import { supportKeys, supportList, supportOptions, supportPool } from "./spectreSupports";
import { RevivalComparison } from "./RevivalComparison";
import { ConditionalSearch } from "./SupportConditions";
import type { SupportGoal } from "./spectreSupportSearch";

const goals = { viability: "Overall", clear: "Clear", boss: "Bossing" };

export function PotentialControls({ enabled, setEnabled, goal, types, setTypes, setGoal }: {
  enabled: boolean; setEnabled: (enabled: boolean) => void; goal: SupportGoal; types: number;
  setTypes: (types: number) => void; setGoal: (goal: SupportGoal) => void;
}) {
  return <section className="atlas-overview-panel monsters-controls monsters-potential" aria-label="Ranking mode">
    <div className="potential-line">
      <div className="potential-modes" role="group" aria-label="Potential">
        <button type="button" aria-pressed={!enabled} onClick={() => setEnabled(false)}>Base Potential</button>
        <button type="button" aria-pressed={enabled} onClick={() => setEnabled(true)}>Supported Potential</button>
      </div>
      {enabled ? <>
        <label>Optimize for
          <select value={goal} onChange={e => setGoal(e.currentTarget.value as SupportGoal)}>
            {Object.entries(goals).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>Reviving Undead types
          <select value={types} onChange={e => setTypes(Number(e.currentTarget.value))}>
            {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
      </> : <p>Compare current skills or find up to five supports per Spectre.</p>}
    </div>
    {enabled && <details className="potential-method">
      <summary>How the {supportKeys.length}-gem search works</summary>
      <p>Sort by Overall, Clear or Bossing to optimize for that score. All three columns use the same winning set.
        Overall breaks ties using the unrounded average. Tied scores favor stronger modeled output, then fewer slots. Expand a Spectre to compare with no supports.</p>
      <p>Solo rankings use up to five compatible supports. Manual gems still control the lineup builder.
        Each different type of reviving Undead adds 7% more damage with Muster. Extra copies add no types.
        Set free Spirit after other reservations. All tested gems are reservation-neutral.</p>
      <p>Feeding Frenzy trades durability for damage. Rage starts empty. Splash assumes a 1.5 m base radius.
        Timed damage refreshes on a target. Grenades count one boss explosion per throw. Open + and compare
        conditional supports to test overlap, outside Impale extraction, Infernal Legion II, Tecrod’s Revenge,
        Soul Eater and Execute III. Compare a full revival cycle to test fire resistance, leech and downtime.
        These scenarios leave rankings unchanged.</p>
      <p><strong>Search pool</strong> · {supportKeys.map(key => supportPool[key][0]).join(" · ")}</p>
    </details>}
  </section>;
}

export function PotentialDetails({ entry }: { entry: Spectre }) {
  const [copy, setCopy] = useState("");
  const { potential, viability: v } = entry;
  if (!potential) return null;
  const keys = supportList(potential.mask);
  const names = keys.map(key => supportPool[key][0]);
  const base = scoreSpectre({ ...entry, options: supportOptions(0, 1, entry.options) }, v.budget,
    { reservationEfficiency: v.reservationEfficiency });
  return <section className="potential-winner">
    <h3><Sparkles size={16} aria-hidden="true" /> Best for {goals[potential.goal]}
      <span>{potential.tested.toLocaleString("en")} sets checked</span>
    </h3>
    {names.length ? <>
      <div className="potential-gems">
        {names.map(name => <span key={name}>{name}</span>)}
        <button type="button" onClick={async () => {
          try {
            await navigator.clipboard.writeText([entry.name, entry.variant, ...names].filter(Boolean).join(" · "));
            setCopy("Copied");
          } catch { setCopy("Select the gems to copy"); }
        }}><Copy size={13} aria-hidden="true" /> {copy || "Copy gems"}</button>
      </div>
      <p>Without → with supports
        <strong>Clear {base.combat.clear.score} → {v.combat.clear.score}</strong>
        <strong>Bossing {base.combat.boss.score} → {v.combat.boss.score}</strong>
        <strong>Overall {base.score} → {v.score}</strong>
      </p>
      {v.basis === "Base damage estimate" && <p>Estimated basic attack. Only summon-wide modifiers are eligible.</p>}
      {v.basis === "Extracted skill model" && <ConditionalSearch entry={entry} goalLabel={goals[potential.goal]} />}
      {v.basis === "Extracted skill model" && !entry.options?.hitsOnly && <RevivalComparison entry={entry} goalLabel={goals[potential.goal]} />}
      {keys.includes("rage") && <p>Rage builds from zero with melee swings. No extra gain for multiple targets.</p>}
      {keys.includes("muster") && <p>Muster counts {entry.options?.types} reviving Undead {entry.options?.types === 1 ? "type" : "types"}.</p>}
    </> : <p>{!v.copies ? "No copies fit this budget." : !potential.tested
      ? "No supported damage event to optimize." : "No eligible set improved this score."}</p>}
  </section>;
}

export function GemSummary({ entry }: { entry: Spectre }) {
  if (!entry.potential?.mask) return null;
  return <span className="monsters-rating-baseline">{supportList(entry.potential.mask).map(k => supportPool[k][0]).join(" · ")}</span>;
}
