import { ChevronDown, TrendingUp, X } from "lucide-react";
import { useId, useState } from "react";
import type { useRecommendedUpgrades } from "../app/useRecommendedUpgrades";
import type { TreeGraph } from "../tree/types";
import type { Upgrade } from "../tree/recommendedUpgrades";

type Props = {
  planner: ReturnType<typeof useRecommendedUpgrades>;
  graph: TreeGraph;
  onPreview: (upgrade?: Upgrade) => void;
  onApply: () => void;
};

export const formatGain = (n: number) => n > 0 && n < 0.005 ? "<0.01" : n.toFixed(2);
const points = (cost: number) => cost + (cost === 1 ? " point" : " points");

function UpgradeBudget({ planner }: Pick<Props, "planner">) {
  const { limit, remaining, setBudget } = planner;
  const [empty, setEmpty] = useState(false);
  const id = useId();
  const change = (n: number) => {
    setEmpty(false);
    setBudget(Math.max(1, Math.min(remaining, Math.floor(n))));
  };
  return <div className="extra-point-budget">
    <label htmlFor={id}>Upgrade budget<small>{remaining} available</small></label>
    <div className="extra-point-stepper">
      <button type="button" className="tool-button" aria-label="Decrease upgrade budget"
        disabled={limit <= 1} onClick={() => change(limit - 1)}>−</button>
      <input type="number" id={id} aria-label="Upgrade budget" min={1} max={remaining} step={1}
        value={empty ? "" : limit} onFocus={e => e.currentTarget.select()} onBlur={() => setEmpty(false)}
        onChange={e => e.currentTarget.value === "" ? setEmpty(true) : change(e.currentTarget.valueAsNumber)} />
      <button type="button" className="tool-button" aria-label="Increase upgrade budget"
        disabled={limit >= remaining} onClick={() => change(limit + 1)}>+</button>
    </div>
  </div>;
}

export function RecommendedUpgrades({ planner, graph, onPreview, onApply }: Props) {
  const { open, setOpen, heat, setHeat, message, loading, top, selected, count, nextCost } = planner;
  const id = useId();
  const target = selected && graph.nodes[selected.id];
  const name = (item: Upgrade) => graph.nodes[item.id].name ?? "#" + item.id;
  return <section className="upgrade-panel" aria-label="Recommended upgrades">
    <button type="button" className="upgrade-toggle" aria-expanded={open} aria-controls={id}
      onClick={() => { if (selected) onPreview(); setOpen(!open); }}>
      <TrendingUp size={16} aria-hidden="true" />Top 5 Recommended Upgrades<ChevronDown size={15} aria-hidden="true" />
    </button>
    <div hidden={!open} id={id}>
      {message ? <p role="status">{message}</p> : <>
        <UpgradeBudget planner={planner} />
        <div className="upgrade-heat">
          <label><input type="checkbox" checked={heat} onChange={e => setHeat(e.currentTarget.checked)} /> Heatmap</label>
          {heat && count > 0 && <span>Low <i /> High</span>}
        </div>
        <p role="status">{loading ? "Ranking paths…" : count
          ? count + (count === 1 ? " match" : " matches") + " · Select a passive to preview."
          : nextCost && Number.isFinite(nextCost) ? "First matching path costs " + points(nextCost) + "."
          : "No upgrades within your remaining points. Try another focus."}</p>
        {count > 0 && <>
          <div className="upgrade-line upgrade-labels" aria-hidden="true">
            <span>Passive</span><span>Pts</span><span>Gain</span><span>Per pt</span>
          </div>
          <ol className="upgrade-list">
            {top.map((item, i) => <li key={item.id}>
              <button className="upgrade-line" type="button" aria-pressed={item === selected}
                ref={item === selected ? planner.selectedButton : undefined}
                aria-label={name(item) + " #" + item.id + ", " + points(item.cost) + ", gain " + formatGain(item.gain) + ", " + formatGain(item.perPoint) + " per point"}
                onClick={() => onPreview(item === selected ? undefined : item)}>
                <span><b>{i + 1}</b>{name(item)}</span>
                <span>{item.cost}</span><span>{formatGain(item.gain)}</span><strong>{formatGain(item.perPoint)}</strong>
              </button>
            </li>)}
          </ol>
          {selected && target && <div className="upgrade-details">
            <div><strong>{name(selected)} · #{selected.id}</strong>
              <button type="button" aria-label="Close upgrade preview" onClick={() => onPreview()}><X size={14} /></button>
            </div>
            {target.stats.map((stat, i) => <span key={i}>{stat}</span>)}
            <p>Passive {formatGain(selected.nodeGain)} · Travel {formatGain(selected.gain - selected.nodeGain)}</p>
            <button className="tool-button" type="button" onClick={onApply}>Allocate {points(selected.cost)}</button>
          </div>}
          <small>Gain is the Build Focus score added along a shortest path. Per pt includes travel and counts only new points.</small>
        </>}
      </>}
    </div>
  </section>;
}
