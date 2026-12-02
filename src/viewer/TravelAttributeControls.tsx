import { useEffect, useRef } from "react";
import { isTravelAttributeNode, normalizeTravelAttributes, travelAttributeChoices, type TravelAttribute, type TravelAttributeSettings } from "../tree/travelAttributes";
import type { TreeNode } from "../tree/types";
import { ControlTooltip } from "./ControlTooltip";

export function TravelAttributeControls({ node, settings, onChange, inspectionRequest }: {
  node?: TreeNode; settings?: TravelAttributeSettings; inspectionRequest?: number; onChange: (settings: TravelAttributeSettings | undefined) => void;
}) {
  const nodeSelect = useRef<HTMLSelectElement>(null);
  useEffect(() => {
    if (!inspectionRequest) return;
    nodeSelect.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    nodeSelect.current?.focus({ preventScroll: true });
  }, [inspectionRequest, node?.id]);
  const defaultAttribute = settings?.defaultAttribute ?? "unassigned";
  const defaultLabel = travelAttributeChoices.find(choice => choice.value === defaultAttribute)!.label;
  const override = node && settings?.nodeOverrides && Object.hasOwn(settings.nodeOverrides, node.id)
    ? settings.nodeOverrides[node.id] : "inherit";
  return <div className="travel-attribute-controls">
    <ControlTooltip id="travel-attribute-default-tooltip" block text={<>
      <strong>Travel default</strong>
      <p>Choose the attribute for travel nodes without an individual override, including future allocations. Unassigned keeps the source value.</p>
      <p>Right-click a travel node, or focus it and press Shift+F10, to edit it without changing allocations.</p>
      <p>Node descriptions, search, Build Summary and Build Focus use the same choices. Connections, point costs and Shortest routing do not change. Choices are saved with this build.</p>
    </>}>
      <div className="travel-attribute-row">
        <label htmlFor="travel-attribute-default">Travel default</label>
        <select id="travel-attribute-default" value={defaultAttribute} aria-describedby="travel-attribute-default-tooltip"
          onChange={event => onChange(normalizeTravelAttributes({ ...settings, defaultAttribute: event.currentTarget.value }))}>
          {travelAttributeChoices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
        </select>
      </div>
    </ControlTooltip>
    {isTravelAttributeNode(node) ? <ControlTooltip id="travel-attribute-node-tooltip" block text={<>
      <strong>Node attribute</strong>
      <p>Override only this travel node. Use default removes its override; Unassigned keeps this node unassigned even when a build-wide default is chosen.</p>
      <p>This changes its attribute, not whether it is allocated. Travel nodes remain excluded from Hulking Form.</p>
    </>}>
      <div className="travel-attribute-row">
        <label htmlFor="travel-attribute-node">Node attribute</label>
        <select ref={nodeSelect} id="travel-attribute-node" value={override} aria-describedby="travel-attribute-node-tooltip"
          onChange={event => {
            const nodeOverrides = { ...settings?.nodeOverrides };
            if (event.currentTarget.value === "inherit") delete nodeOverrides[node.id];
            else nodeOverrides[node.id] = event.currentTarget.value as TravelAttribute;
            onChange(normalizeTravelAttributes({ ...settings, nodeOverrides }));
          }}>
          <option value="inherit">{`Use default (${defaultLabel})`}</option>
          {travelAttributeChoices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
        </select>
      </div>
    </ControlTooltip> : null}
  </div>;
}
