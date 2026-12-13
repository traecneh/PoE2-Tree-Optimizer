import { describe, expect, it } from "vitest";
import { allStatuesUp, solveStatuePuzzle, statuePositions } from "./statuePuzzle";

function click(state: number, position: number) {
  const neighbors = [(position + 7) % 8, position, (position + 1) % 8];
  return neighbors.reduce((next, neighbor) => next ^ (1 << neighbor), state);
}

describe("Eternal Pantheon Ring of Statues", () => {
  it("clicks 12 once when only 10:30, 12, and 1:30 are down", () => {
    const startingState = allStatuesUp ^ ((1 << 7) | (1 << 0) | (1 << 1));
    expect(solveStatuePuzzle(startingState)?.map(index => statuePositions[index])).toEqual(["12"]);
    expect(solveStatuePuzzle(allStatuesUp)).toEqual([]);
  });

  it("finds a minimum-click solution for all 256 starting patterns", () => {
    const queue = [allStatuesUp];
    const distances = new Map([[allStatuesUp, 0]]);
    for (const state of queue) {
      for (const [position] of statuePositions.entries()) {
        const next = click(state, position);
        if (distances.has(next)) continue;
        distances.set(next, distances.get(state)! + 1);
        queue.push(next);
      }
    }

    expect(queue).toHaveLength(256);
    for (const [state, distance] of distances) {
      const steps = solveStatuePuzzle(state);
      expect(steps).toHaveLength(distance);
      expect(steps?.reduce(click, state)).toBe(allStatuesUp);
    }
  });
});
