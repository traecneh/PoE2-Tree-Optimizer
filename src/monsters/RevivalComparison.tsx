import { useEffect, useState } from "react";
import type { Spectre } from "./spectreCatalog";
import { defaultCycle, type CycleComparison, type CycleResult, type CycleSettings } from "./spectreCycle";
import type { CycleRequest } from "./spectreCycle.worker";
import { autoSupportRules as rules, leechResistanceAt } from "./spectreSkills";
import { recoveryWindow, totalFireResistance } from "./spectreRecovery";
import { supportList, supportPool } from "./spectreSupports";
import { defaultMovementMode } from "./spectreViability";

function DrainSummary({ timing }: { timing: CycleResult["timing"] }) {
  const seconds = timing.healthy + timing.low;
  const delay = seconds - timing.withoutLeech;
  return <p>
    {timing.triggered ? `Zero life at ${seconds.toFixed(1)} s` : `No trigger within ${recoveryWindow} s`}
    {delay > 0.01 && <> · {timing.withoutLeech.toFixed(1)} s without leech</>}
    {!timing.triggered && <> · No Tecrod, souls or revival downtime</>}
  </p>;
}

function CycleSummary({ title, result }: { title: string; result: CycleResult }) {
  return <>
    <p>{title}
      <strong>Clear {result.clear}</strong>
      <strong>Bossing {result.boss}</strong>
      <strong>Overall {result.overall}</strong>
    </p>
    <div className="potential-gems">
      {supportList(result.mask).map(key => <span key={key}>{supportPool[key][0]}</span>)}
    </div>
    <p>Estimated Legion contact while active · Clear {Math.round(100 * result.contact.clear)}% · Bossing {Math.round(100 * result.contact.boss)}%</p>
    <DrainSummary timing={result.timing} />
  </>;
}

function CycleTimeline({ timing }: { timing: CycleResult["timing"] }) {
  if (!timing.triggered) return <p>Above Low Life {timing.healthy.toFixed(1)} s · Low Life {timing.low.toFixed(1)} s</p>;
  const phases = [
    ["Above Low Life", timing.healthy], ["Low Life", timing.low], ["Undying", timing.undying], ["Reviving", timing.dead],
  ] as const;
  return <>
    <div aria-hidden="true" className="revival-bar">
      {phases.map(([label, duration]) => <i key={label} style={{ flexGrow: duration }} />)}
    </div>
    <div className="revival-labels">
      {phases.map(([label, duration]) => <span key={label}>{label} {duration.toFixed(1)} s</span>)}
    </div>
    <p>{timing.total.toFixed(1)} s per cycle · {(timing.uptime * 100).toFixed(1)}% active · One shared revival timer</p>
  </>;
}

export function RevivalComparison({ entry, goalLabel }: { entry: Spectre; goalLabel: string }) {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<CycleSettings>(defaultCycle);
  const [result, setResult] = useState<CycleComparison | "error">();
  const goal = entry.potential!.goal;
  const v = entry.viability;
  useEffect(() => {
    if (!open) return;
    const worker = new Worker(new URL("./spectreCycle.worker.ts", import.meta.url), { type: "module" });
    worker.onerror = () => setResult("error");
    worker.onmessage = ({ data }: MessageEvent<CycleComparison | undefined>) => setResult(data ?? "error");
    worker.postMessage({ entry, settings, config: {
      budget: v.budget, reservationEfficiency: v.reservationEfficiency, types: entry.options?.types ?? 1,
      movementMode: entry.movementMode ?? defaultMovementMode, options: entry.options ?? {},
    } } satisfies CycleRequest);
    return () => worker.terminate();
  }, [entry, open, settings, v]);

  function change(patch: Partial<CycleSettings>) {
    setResult(undefined);
    setSettings(prev => ({ ...prev, ...patch }));
  }

  const { souls, tecrod, legion, execute } = rules;
  const fire = totalFireResistance(entry, "auto");
  const leech = entry.kit?.physicalAttackLifeLeechPercent;
  const attacks = entry.kit?.recoveryAttacks;
  const resistance = leechResistanceAt(settings.enemyLevel);
  const leechEnabled = leech && attacks && settings.recoveryAttack !== "off";
  return <details className="potential-method potential-conditions" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Compare a full revival cycle</summary>
    <p>Pin Infernal Legion II and Tecrod’s Revenge. Choose the other three gems for {goalLabel} across the entire cycle,
      including time spent dead. This separate estimate leaves the ranking unchanged.</p>
    <div className="condition-grid">
      <label>
        <span>Total fire resistance
          <select aria-label="Total fire resistance" value={settings.fireResistance}
            onChange={e => change({ fireResistance: e.target.value === "auto" ? "auto" : Number(e.target.value) })}>
            <option value="auto">Auto ({fire}%)</option>
            {Array.from({ length: 22 }, (_, i) => i * 5 - 30).map(n => <option key={n} value={n}>{n}%</option>)}
          </select>
        </span>
        Auto estimates {entry.kit?.fireResistance ?? 0}% base plus {legion.fireResistance}% from the gem, capped at 75%.
        Manual totals include the gem.
      </label>
      {leech && attacks && <>
        <label>
          <span>Enemy level
            <select aria-label="Enemy level" disabled={!leechEnabled} value={settings.enemyLevel}
              onChange={e => change({ enemyLevel: Number(e.target.value) })}>
              {Array.from({ length: 100 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
          </span>
          {leechEnabled ? <>{(resistance * 100).toFixed(2)}% leech resistance reduces {leech}% physical attack leech
            to {(leech * (1 - resistance)).toFixed(2)}% per Spectre.</> : "Leech is off for this comparison."}
        </label>
        <label>
          <span>Attack used for leech
            <select aria-label="Attack used for leech" value={settings.recoveryAttack}
              onChange={e => change({ recoveryAttack: e.target.value as CycleSettings["recoveryAttack"] })}>
              {(["single", "double", "combo"] as const).map(key => <option key={key} value={key}>
                {attacks[key].contacts.length} × {Math.round(100 * attacks[key].damage)}% · {attacks[key].seconds} s
              </option>)}
              <option value="off">No leech</option>
            </select>
          </span>
          Assume every contact lands. Only the strongest one-second recovery applies. Full life clears it.
        </label>
      </>}
      <label>
        <span>Souls per second · Clear
          <select aria-label="Souls per second" value={settings.soulsPerSecond}
            onChange={e => change({ soulsPerSecond: Number(e.target.value) })}>
            {[0, 1, 2, 5].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </span>
        Per Spectre for the first {settings.feedSeconds} s at zero life. Requires enemy deaths within {souls.presence} m.
        No souls against a lone boss.
      </label>
      <label>
        <span><input type="checkbox" checked={settings.lowAtZero}
          onChange={e => change({ lowAtZero: e.target.checked })} />Count zero life for Execute III</span>
        Test the Spectre’s {execute.self}% more hit damage during the {tecrod.duration} s delay.
        Always test Low Life while draining through {Math.round(execute.lowLife * 100)}%. Enemy assumed above Low Life.
      </label>
    </div>
    <div role="status">
      {result === "error" ? "No cycle result available for these settings." : !result ? "Comparing full cycles…" : <>
        <CycleSummary title={`Best cycle for ${goalLabel} · ${result.tested.toLocaleString("en")} sets`} result={result[goal]} />
        <CycleTimeline timing={result[goal].timing} />
        {result[goal].timing.triggered && <p>Soul Eater · {result.average.toFixed(1)} average / {result.peak} peak while undying in Clear.
          Each soul adds {souls.speed * 100}% skill speed up to {souls.limit} souls.
          Lose one every {souls.interval} s after {souls.delay} s without a gain. Death resets stacks.</p>}
        {result.suggested && result.suggested.mask !== result[goal].mask &&
          <CycleSummary title="Fixed Execute III set" result={result.suggested} />}
      </>}
    </div>
    <p>Legion contact estimates how often a target is within {legion.radius} m while the Spectre is alive.
      It uses movement speed, attack range and travel between groups. Actual positioning can vary.
      We assume {Math.round(legion.threshold * 100)}% Flammability and at most one target per copy.</p>
    <p>All {v.copies} copies start at full life and burn together, even out of range. Feeding Frenzy scales self-burn.
      No outside damage, other healing, revival speed or lingering damage during downtime.
      {leechEnabled && <> Leech uses mean hits before armour, capped at {rules.leech.cap.toLocaleString("en")} damage per hit.
        The selected attack affects recovery only. Actual attack frequency can vary.</>}</p>
  </details>;
}
