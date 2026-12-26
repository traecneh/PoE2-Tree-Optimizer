import { ChevronDown, SlidersHorizontal } from "lucide-react";
import type { CombatOptions } from "./spectreEffects";
import { medianProjectileSpeed, supportRules } from "./spectreSkills";
import { assumedProjectileSpeed, clearTargetSeconds, clearWindowSeconds } from "./spectreClear";

const supports = [
  ["rapid", "Rapid Attacks II", "20% increased attack speed. Cooldowns stay fixed."],
  ["splash", "Melee splash", "Strike hits can reach neighbours within 1.5 m."],
  ["pierce", "Pierce III", "Extra pack contacts lose 20% damage per prior target. No extra boss hits."],
] as const;
const projectiles = [
  ["wildshards", "Wildshards II", `${supportRules.wildshardsChance * 100}% chance for projectile spells to fire ${supportRules.wildshardsProjectiles} extra shots in a circle.`],
  ["multishot", "Multishot II", "Two extra projectiles where allowed, 25% less damage and 20% less skill speed."],
  ["acceleration", "Projectile Acceleration", `${supportRules.projectileSpeedPercent}% increased projectile speed.`],
  ["phasing", "Phasing", `Formerly Projectile Acceleration II. ${supportRules.phasingSpeedPercent}% increased speed. Projectiles skip enemies within ${supportRules.phasingDistance} m.`],
] as const;
type Toggle = Exclude<keyof CombatOptions, "gems" | "types" | "conditions">;
const alternatives: Partial<Record<Toggle, Toggle>> = {
  wildshards: "multishot", multishot: "wildshards", acceleration: "phasing", phasing: "acceleration",
};
const assumptions = [
  ["idealClear", "Ideal Clear", `Best rotation, independent shots and fresh cooldowns. Targets last ${clearWindowSeconds} s with no loss from delayed aim or range gaps.`],
  ["relativeSpeed", "Relative projectile speeds", `Clear only. Scale extracted speeds around ${assumedProjectileSpeed} m/s at the median (${medianProjectileSpeed}). The conversion is estimated.`],
  ["fullClip", "Longer animations", "Use longer clips for Bossing and Ideal Clear too. Practical Clear already uses them."],
  ["engage", "Leap to engage", "Assume a valid gap and compare leap time with walking. No extra hits."],
  ["followUp", "Corrupted Blood follow-up", "Try alternating an applying attack and a basic hit. Includes inferred tentacle impacts."],
  ["hitsOnly", "Direct hits only", "Exclude Ignite, Poison, Corrupted Blood and persistent damage. Keep shared Shock."],
] as const;

export function CombatSettings({ options, onChange, supported }: {
  supported?: boolean;
  options: CombatOptions; onChange: (options: CombatOptions) => void;
}) {
  const selected = [...supports, ...projectiles, ...assumptions].filter(([key]) => options[key]);
  return <details className="atlas-overview-panel monsters-controls monsters-model">
    <summary>
      <SlidersHorizontal size={17} aria-hidden="true" />
      <strong>Combat settings</strong>
      <span>{supported && "Manual gems for lineups · "}{selected.length ? selected.map(([, title]) => title).join(" · ") : "Base skills · No supports"}</span>
      <ChevronDown size={16} aria-hidden="true" />
    </summary>
    <div className="monsters-model-grid">
      {[supports, projectiles, assumptions].map((list, index) => <fieldset key={index}>
        <legend>{["Support effects", "Projectile supports", "Compare assumptions"][index]}</legend>
        {list.map(([key, title, description]) => <label key={key}>
          <input type="checkbox" aria-label={title} checked={Boolean(options[key])}
            disabled={key === "followUp" && options.hitsOnly}
            onChange={event => {
              const checked = event.currentTarget.checked;
              const next = { ...options, [key]: checked };
              const alternative = alternatives[key];
              if (checked && alternative) next[alternative] = false;
              if (key === "hitsOnly" && checked) next.followUp = false;
              onChange(next);
            }} />
          <span>{title}<small>{description}</small></span>
        </label>)}
        {list === projectiles && <small>Choose up to one extra projectile support and one speed support. Wildshards and speed affect Clear only.</small>}
      </fieldset>)}
    </div>
    <div className="monsters-model-footer">
      <p>Practical Clear assumes {clearTargetSeconds} s per target and carries cooldowns between packs.
        {supported ? "Manual supports only affect lineups. Both modes use the selected combat assumptions." :
          "Rankings and lineups use the same settings."} Spirit costs stay the same.</p>
      <button type="button" disabled={!selected.length} onClick={() => onChange({})}>Reset combat</button>
    </div>
  </details>;
}
