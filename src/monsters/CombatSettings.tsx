import { ChevronDown, SlidersHorizontal } from "lucide-react";
import type { CombatOptions } from "./spectreEffects";

const supports = [
  ["rapid", "Rapid Attacks II", "20% increased attack speed. Cooldowns stay fixed."],
  ["splash", "Melee splash", "Strike hits can reach neighbours within 1.5 m."],
  ["multishot", "Multishot II", "Two extra projectiles where allowed, 25% less damage and 20% less skill speed."],
  ["pierce", "Pierce III", "Extra pack contacts lose 20% damage per prior target. No extra boss hits."],
] as const;
const assumptions = [
  ["fullClip", "Longer animations", "Use the longer clip when a cast also has a different animation length."],
  ["engage", "Leap to engage", "Assume a valid gap and compare leap time with walking. No extra hits."],
  ["followUp", "Corrupted Blood follow-up", "Try alternating an applying attack and a basic hit. Includes inferred tentacle impacts."],
  ["hitsOnly", "Direct hits only", "Exclude Ignite, Poison and Corrupted Blood. Keep shared Shock."],
] as const;

export function CombatSettings({ options, onChange }: {
  options: CombatOptions; onChange: (options: CombatOptions) => void;
}) {
  const selected = [...supports, ...assumptions].filter(([key]) => options[key]);
  return <details className="atlas-overview-panel monsters-controls monsters-model">
    <summary>
      <SlidersHorizontal size={17} aria-hidden="true" />
      <strong>Combat settings</strong>
      <span>{selected.length ? selected.map(([, title]) => title).join(" · ") : "Base skills · No supports"}</span>
      <ChevronDown size={16} aria-hidden="true" />
    </summary>
    <div className="monsters-model-grid">
      {[supports, assumptions].map((list, index) => <fieldset key={index}>
        <legend>{index ? "Compare assumptions" : "Support effects"}</legend>
        {list.map(([key, title, description]) => <label key={key}>
          <input type="checkbox" checked={Boolean(options[key])}
            disabled={key === "followUp" && options.hitsOnly}
            onChange={event => {
              const checked = event.currentTarget.checked;
              const next = { ...options, [key]: checked };
              if (key === "hitsOnly" && checked) next.followUp = false;
              onChange(next);
            }} />
          <span>{title}<small>{description}</small></span>
        </label>)}
      </fieldset>)}
    </div>
    <div className="monsters-model-footer">
      <p>Applies to compatible skills in rankings and lineups. Spirit costs stay the same. Skill cards show base values.
        The model assumes one active Ignite and Poison per enemy. Actual skill choices and positioning vary.</p>
      <button type="button" disabled={!selected.length} onClick={() => onChange({})}>Reset combat</button>
    </div>
  </details>;
}
