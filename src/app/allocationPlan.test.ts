import { describe, expect, it } from "vitest";
import { allocationPlanHasPreview, discardAllocationPlanPreview, emptyAllocationPlanForStart, type AllocationPlan } from "./allocationPlan";

describe("discard allocation preview", () => {
  it.each<Partial<AllocationPlan>>([
    { previewNodePath: ["start", "new"] }, { previewEdgeKeys: ["new::start"] }, { previewRouteNodePath: ["new"] },
    { previewHighlightNodeIds: ["new"] }, { previewHighlightEdgeKeys: ["new::start"] }, { noAllocationPathNodeId: "unreachable" },
  ])("detects and removes every kind of pending state: %j", preview => {
    const plan = { ...emptyAllocationPlanForStart("start"), committedNodePath: ["start", "junction", "left", "right"],
      committedEdgeKeys: ["junction::start", "junction::left", "junction::right"], ...preview };
    const before = JSON.stringify(plan);
    expect(allocationPlanHasPreview(plan)).toBe(true);
    const discarded = discardAllocationPlanPreview(plan);
    expect(allocationPlanHasPreview(discarded)).toBe(false);
    expect(discarded.committedNodePath).toBe(plan.committedNodePath);
    expect(discarded.committedEdgeKeys).toBe(plan.committedEdgeKeys);
    expect(JSON.stringify(plan)).toBe(before);
  });

  it("leaves an already committed tree untouched", () => {
    const plan = emptyAllocationPlanForStart("start");
    expect(allocationPlanHasPreview(plan)).toBe(false);
    expect(discardAllocationPlanPreview(plan)).toBe(plan);
  });
});
