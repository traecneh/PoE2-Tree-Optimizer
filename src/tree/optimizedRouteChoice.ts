// Bump when passive matching, weights, skill/support rules or route scoring change.
export const currentPassiveScoringVersion = 1;

export type RouteScoreVersion = {
  treeVersion: string;
  treeFingerprint: string;
  scoringVersion: number;
};

export type OptimizedRouteChoice = {
  routeIndex: number;
  routeNumber: number;
  routeCount: number;
  pointCost: number;
  pointDeltaFromBest: number;
  pointCostRouteNumber: number;
  pointCostRouteCount: number;
  preferenceScore?: number;
  baselinePointCost?: number;
  scoreVersion?: RouteScoreVersion;
};

export function currentOptimizedRouteChoice(
  choice: OptimizedRouteChoice | undefined,
  currentVersion: RouteScoreVersion | undefined,
): OptimizedRouteChoice | undefined {
  if (!choice || choice.preferenceScore === undefined) return choice;
  const savedVersion = choice.scoreVersion;
  return routeScoreVersionsMatch(savedVersion, currentVersion) ? choice : undefined;
}

export function routeScoreVersionsMatch(saved: RouteScoreVersion | undefined, current: RouteScoreVersion | undefined): boolean {
  return !!saved && !!current && saved.treeVersion === current.treeVersion
    && saved.treeFingerprint === current.treeFingerprint && saved.scoringVersion === current.scoringVersion;
}

export function normalizeOptimizedRouteChoice(value: unknown): OptimizedRouteChoice | undefined {
  if (!isRecord(value)) return undefined;

  const choice = {
    routeIndex: value.routeIndex,
    routeNumber: value.routeNumber,
    routeCount: value.routeCount,
    pointCost: value.pointCost,
    pointDeltaFromBest: value.pointDeltaFromBest,
    pointCostRouteNumber: value.pointCostRouteNumber,
    pointCostRouteCount: value.pointCostRouteCount,
  };

  if (
    !isNonNegativeInteger(choice.routeIndex)
    || !isPositiveInteger(choice.routeNumber)
    || !isPositiveInteger(choice.routeCount)
    || !isNonNegativeInteger(choice.pointCost)
    || !isNonNegativeInteger(choice.pointDeltaFromBest)
    || !isPositiveInteger(choice.pointCostRouteNumber)
    || !isPositiveInteger(choice.pointCostRouteCount)
    || choice.routeNumber !== choice.routeIndex + 1
    || choice.routeNumber > choice.routeCount
    || choice.pointCostRouteNumber > choice.pointCostRouteCount
  ) {
    return undefined;
  }

  const scoreVersion = normalizeRouteScoreVersion(value.scoreVersion);
  return {
    ...choice,
    ...(typeof value.preferenceScore === "number" && Number.isFinite(value.preferenceScore) && isNonNegativeInteger(value.baselinePointCost)
      ? { preferenceScore: value.preferenceScore, baselinePointCost: value.baselinePointCost,
        ...(scoreVersion ? { scoreVersion } : {}) } : {}),
  } as OptimizedRouteChoice;
}

export function normalizeRouteScoreVersion(value: unknown): RouteScoreVersion | undefined {
  if (!isRecord(value)
    || typeof value.treeVersion !== "string" || !value.treeVersion.trim()
    || typeof value.treeFingerprint !== "string" || !value.treeFingerprint.trim()
    || !isPositiveInteger(value.scoringVersion) || !Number.isSafeInteger(value.scoringVersion)) return undefined;
  return { treeVersion: value.treeVersion, treeFingerprint: value.treeFingerprint, scoringVersion: value.scoringVersion };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}
