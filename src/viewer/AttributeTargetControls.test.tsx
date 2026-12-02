import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { AttributeBaseline, AttributeTargetCheck, AttributeTargets } from "../tree/attributeTargets";
import { AttributeTargetControls } from "./AttributeTargetControls";

const check: AttributeTargetCheck = { scope: "Main", totals: { strength: 5, dexterity: 10, intelligence: 0 }, unassigned: 5,
  shortfalls: [{ attribute: "strength", total: 5, target: 10, missing: 5 }] };
describe("attribute target controls", () => {
  it("keeps targets and base/gear in one compact two-row editor, preserving each while editing the other", () => {
    function Harness() {
      const [targets, setTargets] = useState<AttributeTargets | undefined>({ strength: 150 });
      const [baseline, setBaseline] = useState<AttributeBaseline>();
      return <AttributeTargetControls targets={targets} baseline={baseline} checks={[]} preview={false} onChange={setTargets} onBaselineChange={setBaseline} />;
    }
    render(<Harness />);
    expect(screen.getByText("Attribute targets", { selector: "summary" }).parentElement).not.toHaveProperty("open", true);
    fireEvent.click(screen.getByText("Attribute targets", { selector: "summary" }));
    expect(screen.getByRole("table", { name: "Attribute inputs" }).querySelectorAll("tbody tr")).toHaveLength(2);
    expect(screen.getAllByRole("spinbutton")).toHaveLength(6);
    fireEvent.change(screen.getByLabelText("Strength base/gear"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("Dexterity base/gear"), { target: { value: "25" } });
    expect(screen.getByLabelText("Strength target")).toHaveProperty("value", "150");
    fireEvent.change(screen.getByLabelText("Strength target"), { target: { value: "175" } });
    expect(screen.getByLabelText("Strength base/gear")).toHaveProperty("value", "100");
    fireEvent.change(screen.getByLabelText("Strength base/gear"), { target: { value: "" } });
    expect(screen.getByLabelText("Strength target")).toHaveProperty("value", "175");
    expect(screen.getByLabelText("Dexterity base/gear")).toHaveProperty("value", "25");
  });

  it("labels totals with base/gear as estimates and explains the pre-tree input convention in the tooltip", async () => {
    render(<AttributeTargetControls targets={{ strength: 10 }} baseline={{ strength: 5 }} checks={[{ ...check, shortfalls: [] }]} preview onChange={() => undefined} onBaselineChange={() => undefined} />);
    expect(screen.getByRole("status", { name: "Preview attribute check" }).textContent).toContain("Preview estimate");
    expect(screen.getByText("Targets met")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "About attribute targets" }));
    const help = await screen.findByRole("dialog", { name: "About attribute targets" });
    expect(help.textContent).toContain("before tree modifiers");
    expect(help.textContent).toContain("Do not enter character-sheet totals");
    expect(help.textContent).toContain("shared across W1/W2");
  });

  it("starts optional and collapsed, accepts three independent targets and clears them", () => {
    function Harness() {
      const [targets, setTargets] = useState<AttributeTargets>();
      return <AttributeTargetControls targets={targets} checks={[]} preview={false} onChange={setTargets} />;
    }
    render(<Harness />);
    expect(screen.queryByRole("status")).toBeNull();
    const summary = screen.getByText("Attribute targets", { selector: "summary" });
    expect(summary.parentElement).not.toHaveProperty("open", true);
    fireEvent.click(summary);
    fireEvent.change(screen.getByLabelText("Strength target"), { target: { value: "25" } });
    fireEvent.change(screen.getByLabelText("Dexterity target"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("Intelligence target"), { target: { value: "35" } });
    expect(screen.getByLabelText("Strength target")).toHaveProperty("value", "25");
    expect(screen.getByLabelText("Dexterity target")).toHaveProperty("value", "30");
    expect(screen.getByLabelText("Intelligence target")).toHaveProperty("value", "35");
    fireEvent.change(screen.getByLabelText("Strength target"), { target: { value: "" } });
    expect(screen.getByLabelText("Strength target")).toHaveProperty("value", "");
    expect(screen.getByLabelText("Dexterity target")).toHaveProperty("value", "30");
  });

  it("keeps a shortfall visible with the editor collapsed, with scope and totals available", async () => {
    render(<AttributeTargetControls targets={{ strength: 10 }} checks={[check]} preview onChange={() => undefined} />);
    expect(screen.getByRole("status", { name: "Preview attribute check" }).textContent).toContain("Shortfall: STR 5");
    expect(screen.getByText("STR 5/10 \u00b7 5 unassigned")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "About attribute targets" }));
    const help = await screen.findByRole("dialog", { name: "About attribute targets" });
    expect(help.textContent).toContain("not total character attributes");
    expect(help.textContent).toContain("Warnings only");
    expect(help.textContent).toContain("Unassigned travel attributes");
  });

  it("shows both weapon sets instead of claiming a combined target is met", () => {
    render(<AttributeTargetControls targets={{ strength: 10 }} checks={[{ ...check, scope: "W1", shortfalls: [] }, { ...check, scope: "W2" }]} preview={false} onChange={() => undefined} />);
    expect(screen.getByText("W1: Tree targets met")).toBeTruthy();
    expect(screen.getByText("W2: Shortfall: STR 5")).toBeTruthy();
    expect(screen.getByRole("status", { name: "Current attribute check" })).toBeTruthy();
  });
});
