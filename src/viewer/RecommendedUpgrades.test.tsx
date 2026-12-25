import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { rankUpgrades } from "../tree/recommendedUpgrades";
import type { RankMessage, RankingReply } from "../tree/upgradeSession";
import { describe, expect, it, vi } from "vitest";
import { useRecommendedUpgrades } from "../app/useRecommendedUpgrades";
import type { AllocatedTreeScoreInputs } from "../tree/allocatedTreeScore";
import { optimizerTreeFingerprint } from "../tree/buildGoalsValidation";
import { currentPassiveScoringVersion } from "../tree/optimizedRouteChoice";
import { sampleGraph as graph } from "../tree/sampleGraph";
import { RecommendedUpgrades } from "./RecommendedUpgrades";

const input: AllocatedTreeScoreInputs = {
  graph, rootNodeId: "mercenary_start", nodeIds: ["mercenary_start"], edgeKeys: [],
  settings: { mode: "weighted", preferences: [{ id: "projectileDamage", weight: 1 }, { id: "criticalChance", weight: 1 }], extraPointBudget: 0 },
  scoreVersion: { treeVersion: graph.gameVersion, treeFingerprint: optimizerTreeFingerprint(graph), scoringVersion: currentPassiveScoringVersion },
};

function Example({ paused, current = input, apply = vi.fn() }: { paused?: string; current?: AllocatedTreeScoreInputs; apply?: () => void }) {
  const planner = useRecommendedUpgrades(current, 10, paused);
  return <>
    <RecommendedUpgrades planner={planner} graph={graph} onPreview={planner.setSelection} onApply={apply} />
    <output data-testid="rings">{planner.heatmap?.size ?? 0}</output>
    <output data-testid="path">{planner.preview?.nodes.size ?? 0}</output>
  </>;
}

describe("recommended upgrades panel", () => {
  it("ignores late worker messages, retains a preview through the full pass and reuses a finished ranking", () => {
    const requests: RankMessage[] = [];
    const stop = vi.fn();
    class Channel {
      static current: Channel;
      constructor() { Channel.current = this; }
      onmessage?: (event: { data: RankingReply }) => void;
      postMessage(request: RankMessage) { requests.push(request); }
      terminate = stop;
    }
    vi.stubGlobal("Worker", Channel);
    try {
      const { rerender, unmount } = render(<Example />);
      const toggle = () => fireEvent.click(screen.getByRole("button", { name: /Top 5/ }));
      const respond = (index: number, through = Infinity) => act(() => {
        const { id, input: build, mainLimit } = requests[index];
        const result = rankUpgrades({ input: { ...build, graph }, mainLimit });
        Channel.current.onmessage?.({ data: { id, result, through } });
      });
      toggle();
      expect(requests[0].graph).toBe(graph);
      respond(0, 5);
      fireEvent.click(screen.getByRole("button", { name: /Precise Shot/ }));
      respond(0);
      expect(screen.getByTestId("path").textContent).toBe("2");
      rerender(<Example current={{ ...input, settings: { ...input.settings, preferences: [{ id: "projectileDamage", weight: 3 }] } }} />);
      expect(requests[1].graph).toBeUndefined();
      respond(0);
      expect(screen.queryByRole("list")).toBeNull();
      respond(1);
      expect(within(screen.getByRole("list")).getAllByRole("button")).toHaveLength(1);
      toggle();
      toggle();
      expect(requests).toHaveLength(2);
      expect(screen.getByTestId("path").textContent).toBe("0");
      unmount();
      expect(stop).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps heat opt-in, filters paths when the budget changes and requires a separate apply", () => {
    const apply = vi.fn();
    render(<Example apply={apply} />);
    fireEvent.click(screen.getByRole("button", { name: /Top 5/ }));
    expect(screen.getByRole("spinbutton")).toHaveProperty("value", "5");
    expect(screen.getByTestId("rings").textContent).toBe("0");
    fireEvent.click(screen.getByRole("checkbox", { name: "Heatmap" }));
    expect(screen.getByTestId("rings").textContent).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: /Precise Shot/ }));
    expect(screen.getByTestId("path").textContent).toBe("2");
    expect(apply).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "1" } });
    expect(screen.getByTestId("rings").textContent).toBe("1");
    expect(screen.getByTestId("path").textContent).toBe("0");
    fireEvent.click(within(screen.getByRole("list")).getByRole("button"));
    fireEvent.click(screen.getByRole("button", { name: "Allocate 1 point" }));
    expect(apply).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: /Top 5/ }));
    expect(screen.getByTestId("rings").textContent).toBe("0");
    expect(screen.getByTestId("path").textContent).toBe("0");
  });

  it("removes stale rankings when the input changes or a different preview is pending", () => {
    const { rerender } = render(<Example />);
    fireEvent.click(screen.getByRole("button", { name: /Top 5/ }));
    fireEvent.click(screen.getByRole("button", { name: /Precise Shot/ }));
    rerender(<Example paused="Finish preview" />);
    expect(screen.getByText("Finish preview")).toBeDefined();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByTestId("path").textContent).toBe("0");
    rerender(<Example current={{ ...input, settings: { ...input.settings, preferences: [{ id: "projectileDamage", weight: 3 }] } }} />);
    expect(within(screen.getByRole("list")).getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /Precise Shot/ })).toBeNull();
  });
});
