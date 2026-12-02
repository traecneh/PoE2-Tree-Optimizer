import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { TreeNode } from "../tree/types";
import { TravelAttributeControls } from "./TravelAttributeControls";

const node: TreeNode = { id: "travel", name: "Attribute", stats: ["+5 to any Attribute"], flags: { attribute: true }, position: { x: 0, y: 0 } };

describe("TravelAttributeControls", () => {
  it("offers an unassigned default without requiring a selected node", () => {
    const onChange = vi.fn();
    render(<TravelAttributeControls onChange={onChange} />);
    expect(screen.getByLabelText("Travel default")).toHaveProperty("value", "unassigned");
    expect(screen.queryByLabelText("Node attribute")).toBeNull();
    fireEvent.change(screen.getByLabelText("Travel default"), { target: { value: "strength" } });
    expect(onChange).toHaveBeenCalledWith({ defaultAttribute: "strength" });
    expect(document.getElementById("travel-attribute-default-tooltip")?.textContent).toContain("including future allocations");
  });

  it("preserves per-node overrides when changing the default and can clear an override", () => {
    const onChange = vi.fn();
    render(<TravelAttributeControls node={node} settings={{ defaultAttribute: "strength", nodeOverrides: { travel: "dexterity" } }} onChange={onChange} />);
    expect(screen.getByLabelText("Node attribute")).toHaveProperty("value", "dexterity");
    fireEvent.change(screen.getByLabelText("Travel default"), { target: { value: "intelligence" } });
    expect(onChange).toHaveBeenLastCalledWith({ defaultAttribute: "intelligence", nodeOverrides: { travel: "dexterity" } });
    fireEvent.change(screen.getByLabelText("Node attribute"), { target: { value: "inherit" } });
    expect(onChange).toHaveBeenLastCalledWith({ defaultAttribute: "strength" });
  });

  it("distinguishes a deliberately unassigned node from inheritance", () => {
    const onChange = vi.fn();
    render(<TravelAttributeControls node={node} settings={{ defaultAttribute: "strength" }} onChange={onChange} />);
    expect(screen.getByLabelText("Node attribute")).toHaveProperty("value", "inherit");
    expect(screen.getByRole("option", { name: "Use default (Strength)" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Node attribute"), { target: { value: "unassigned" } });
    expect(onChange).toHaveBeenLastCalledWith({ defaultAttribute: "strength", nodeOverrides: { travel: "unassigned" } });
  });

  it("does not offer a node override for an ordinary passive", () => {
    render(<TravelAttributeControls node={{ ...node, flags: { small: true } }} onChange={vi.fn()} />);
    expect(screen.queryByLabelText("Node attribute")).toBeNull();
  });
});
