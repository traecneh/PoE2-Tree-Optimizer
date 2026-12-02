import { useId } from "react";
import { normalizeAttributeBaseline, normalizeAttributeTargets, targetAttributes, type AttributeBaseline, type AttributeTargetCheck, type AttributeTargets } from "../tree/attributeTargets";
import { InfoTooltip } from "./ControlTooltip";

export function AttributeTargetControls({ targets, baseline, checks, preview, onChange, onBaselineChange }: {
  targets?: AttributeTargets;
  baseline?: AttributeBaseline;
  checks: AttributeTargetCheck[];
  preview: boolean;
  onChange: (targets: AttributeTargets | undefined) => void;
  onBaselineChange?: (baseline: AttributeBaseline | undefined) => void;
}) {
  const id = useId();
  const hasShortfall = checks.some(check => check.shortfalls.length > 0);
  const hasBaseline = !!normalizeAttributeBaseline(baseline);
  return <section className="attribute-targets" aria-label="Attribute targets">
    <div className="attribute-targets-heading">
      <details>
        <summary>Attribute targets</summary>
        <table className="attribute-target-inputs" aria-label="Attribute inputs">
          <thead><tr><th aria-label="Input" />{targetAttributes.map(attribute => <th key={attribute.id} scope="col">{attribute.shortLabel}</th>)}</tr></thead>
          <tbody><tr><th scope="row">Target</th>{targetAttributes.map(attribute => <td key={attribute.id}>
            <input id={`${id}-${attribute.id}`} type="number" min="1" step="1" inputMode="numeric"
              aria-label={`${attribute.label} target`} aria-describedby={`${id}-help`} placeholder="Off"
              value={targets?.[attribute.id] ?? ""}
              onChange={event => {
                const next = { ...targets };
                const value = event.currentTarget.value;
                if (!value) delete next[attribute.id];
                else next[attribute.id] = Number(value);
                onChange(normalizeAttributeTargets(next));
              }} />
          </td>)}</tr>
          {onBaselineChange ? <tr><th scope="row">Base/gear</th>{targetAttributes.map(attribute => <td key={attribute.id}>
            <input id={`${id}-baseline-${attribute.id}`} type="number" min="0" step="1" inputMode="numeric"
              aria-label={`${attribute.label} base/gear`} aria-describedby={`${id}-help`} placeholder="0"
              value={baseline?.[attribute.id] ?? ""}
              onChange={event => {
                const next = { ...baseline };
                const value = event.currentTarget.value;
                if (!value) delete next[attribute.id];
                else next[attribute.id] = Number(value);
                onBaselineChange(normalizeAttributeBaseline(next));
              }} />
          </td>)}</tr> : null}</tbody>
        </table>
      </details>
      <InfoTooltip id={`${id}-help`} label="About attribute targets">
        <p>Optional minimums. Blank targets are disabled. With Base/gear blank, totals are tree-only, not total character attributes.</p>
        <p>Base/gear: enter flat class and gear attributes before tree modifiers, excluding tree gains. Do not enter character-sheet totals. These inputs are shared across W1/W2; weapon-specific gear and gear percentage modifiers are not inferred.</p>
        <p>Includes the main route or preview, allocated ascendancy and each weapon set separately. Tree multipliers apply once to combined flat values, then totals round down. Unassigned travel attributes, conditional effects and unsupported conversions are not guessed.</p>
        <p>Warnings only: targets do not change routing or block Apply. With Attributes selected, Build Focus uses Base/gear to value attribute gains; edits clear stale candidates. Shortest and point costs stay unchanged. Save keeps these settings with the build.</p>
      </InfoTooltip>
    </div>
    {checks.length ? <div className={`attribute-target-status ${hasShortfall ? "shortfall" : "met"}`} role="status" aria-label={preview ? "Preview attribute check" : "Current attribute check"}>
      <span className="attribute-target-scope">{preview ? hasBaseline ? "Preview estimate" : "Preview tree" : hasBaseline ? "Current estimate" : "Current tree"}</span>
      {checks.map(check => <p key={check.scope}>
        {checks.length > 1 ? `${check.scope}: ` : ""}
        {check.shortfalls.length ? `Shortfall: ${check.shortfalls.map(row => `${targetAttributes.find(attribute => attribute.id === row.attribute)!.shortLabel} ${row.missing}`).join(" \u00b7 ")}` : hasBaseline ? "Targets met" : "Tree targets met"}
      </p>)}
      <details className="attribute-target-totals">
        <summary>Totals</summary>
        {checks.map(check => <p key={check.scope}>{checks.length > 1 ? `${check.scope}: ` : ""}{targetAttributes.filter(attribute => targets?.[attribute.id]).map(attribute => `${attribute.shortLabel} ${check.totals[attribute.id]}/${targets![attribute.id]}`).join(" \u00b7 ")}{check.unassigned > 0 ? ` \u00b7 ${check.unassigned} unassigned` : ""}</p>)}
      </details>
    </div> : null}
  </section>;
}
