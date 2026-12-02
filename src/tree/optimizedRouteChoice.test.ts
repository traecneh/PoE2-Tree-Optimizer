import { describe, expect, it } from "vitest";
import {
  currentOptimizedRouteChoice,
  currentPassiveScoringVersion,
  normalizeOptimizedRouteChoice,
  type OptimizedRouteChoice,
  type RouteScoreVersion,
} from "./optimizedRouteChoice";

const version: RouteScoreVersion = {
  treeVersion: "0.5.5f", treeFingerprint: "tree-v1-1234-abcd", scoringVersion: currentPassiveScoringVersion,
};
const shortest: OptimizedRouteChoice = {
  routeIndex: 0, routeNumber: 1, routeCount: 1, pointCost: 2, pointDeltaFromBest: 0,
  pointCostRouteNumber: 1, pointCostRouteCount: 1,
};
const scored: OptimizedRouteChoice = { ...shortest, preferenceScore: 4.2, baselinePointCost: 2, scoreVersion: version };

describe("saved route score compatibility", () => {
  it("normalizes and retains a complete score version without mutating its source", () => {
    const result = normalizeOptimizedRouteChoice(scored);
    expect(result).toEqual(scored);
    expect(result?.scoreVersion).not.toBe(version);
    expect(currentOptimizedRouteChoice(result, { ...version })).toBe(result);
  });

  it.each([
    { ...version, treeVersion: "0.5.5g" },
    { ...version, treeFingerprint: "tree-v1-4321-dcba" },
    { ...version, scoringVersion: currentPassiveScoringVersion + 1 },
    undefined,
  ])("hides the whole scored badge rather than presenting old values as shortest: %j", current => {
    expect(currentOptimizedRouteChoice(scored, current)).toBeUndefined();
    expect(scored.preferenceScore).toBe(4.2);
  });

  it("keeps legacy scores readable but does not silently stamp them as current", () => {
    const { scoreVersion: _version, ...legacy } = scored;
    const normalized = normalizeOptimizedRouteChoice(legacy);
    expect(normalized).toEqual(legacy);
    expect(currentOptimizedRouteChoice(normalized, version)).toBeUndefined();
  });

  it("retains future scoring versions for backups without treating them as current", () => {
    const future = { ...scored, scoreVersion: { ...version, scoringVersion: currentPassiveScoringVersion + 1 } };
    expect(normalizeOptimizedRouteChoice(future)).toEqual(future);
    expect(currentOptimizedRouteChoice(future, version)).toBeUndefined();
  });

  it.each([null, [], {}, { ...version, treeVersion: " " }, { ...version, treeFingerprint: "" },
    { ...version, treeFingerprint: 123 }, { ...version, scoringVersion: "1" }, { ...version, scoringVersion: 0 },
    { ...version, scoringVersion: 1.5 }, { ...version, scoringVersion: Infinity },
    { ...version, scoringVersion: Number.MAX_SAFE_INTEGER + 1 },
  ])("does not trust malformed score version metadata: %j", scoreVersion => {
    const result = normalizeOptimizedRouteChoice({ ...scored, scoreVersion });
    expect(result?.preferenceScore).toBe(4.2);
    expect(result?.scoreVersion).toBeUndefined();
    expect(currentOptimizedRouteChoice(result, version)).toBeUndefined();
  });

  it("leaves shortest-route metadata unchanged, including legacy builds", () => {
    expect(normalizeOptimizedRouteChoice(shortest)).toEqual(shortest);
    expect(normalizeOptimizedRouteChoice({ ...shortest, scoreVersion: version })).toEqual(shortest);
    expect(currentOptimizedRouteChoice(shortest, undefined)).toBe(shortest);
    expect(currentOptimizedRouteChoice(undefined, version)).toBeUndefined();
  });
});
