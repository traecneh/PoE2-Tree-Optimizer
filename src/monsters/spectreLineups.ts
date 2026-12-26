import type { Spectre } from "./spectreCatalog";
import { addDelivery } from "./spectreEffects";
import { spectreSpiritCost } from "./spectreSpirit";
import { clearScenarios, effectWindow } from "./spectreClear";
import { blendClear, lineupGroupDelivery, sharedShockOutput, type DamageDelivery } from "./spectreViability";

export type LineupMember = { spectre: Spectre; copies: number };

export function lineupSpirit(members: readonly LineupMember[], reservationEfficiency = 0) {
  return members.reduce((sum, { spectre, copies }) => sum + spectreSpiritCost(spectre.spirit, reservationEfficiency) * copies, 0);
}

function buildGroup(member: LineupMember) {
  const { spectre, copies } = member;
  const { packs, boss } = lineupGroupDelivery(spectre, copies);
  return { member, boss, packs: packs.map(phases => ({
    footprint: phases.reduce((sum, phase) => sum + phase.share * phase.footprint, 0),
    phases: phases.map(phase => {
      // Precompute once per copy count, not for every candidate lineup.
      const coverage = -Math.expm1(copies * Math.log1p(-phase.footprint));
      const distances = coverageSamples.map(([q]) => phase.footprint
        ? -Math.expm1(Math.log1p(-q * coverage) / copies) / phase.footprint : 0);
      return { ...phase, distances };
    }),
  })) };
}

type LineupGroup = ReturnType<typeof buildGroup>;

// Eight-point Gauss–Legendre quadrature on [0, 1].
const coverageSamples = [
  [0.0198550718, 0.0506142681], [0.1016667613, 0.1111905172],
  [0.2372337950, 0.1568533229], [0.4082826788, 0.1813418917],
  [0.5917173212, 0.1813418917], [0.7627662050, 0.1568533229],
  [0.8983332387, 0.1111905172], [0.9801449282, 0.0506142681],
];

function packOverlap(groups: readonly LineupGroup[], focus: LineupGroup, index: number, distances: number[]) {
  if (groups.length === 1) return 1;
  // Most searches evaluate millions of pairs with the same few copy counts.
  // Evaluate integer powers directly in this hot loop.
  let overlap = 0;
  for (let i = 0; i < distances.length; i++) {
    let miss = 1;
    for (const group of groups) {
      if (group === focus) continue;
      const copies = group.member.copies;
      const p = 1 - group.packs[index].footprint * distances[i];
      if (copies > 32 || !Number.isInteger(copies)) miss *= p ** copies;
      else for (let n = 0; n < copies; n++) miss *= p;
    }
    overlap += coverageSamples[i][1] * miss;
  }
  return overlap;
}

function sumOutput(groups: readonly LineupGroup[]) {
  const boss: DamageDelivery = { damageRate: 0, shockRate: 0, weightedShockMagnitude: 0 };
  let ideal = true;
  for (const group of groups) {
    addDelivery(boss, group.boss);
    if (!group.member.spectre.options?.idealClear) ideal = false;
  }
  const seconds = effectWindow(ideal);
  const packs = clearScenarios.map(({ targets }, i) => {
    const total: DamageDelivery = { damageRate: 0, shockRate: 0, weightedShockMagnitude: 0 };
    for (const group of groups) {
      for (const phase of group.packs[i].phases) {
        addDelivery(total, phase, packOverlap(groups, group, i, phase.distances));
      }
    }
    return sharedShockOutput(total, targets, seconds);
  });
  return { clear: blendClear(packs), boss: sharedShockOutput(boss, 1) };
}

export function scoreLineup(members: readonly LineupMember[]) {
  return sumOutput(members.filter(member => member.copies > 0).map(buildGroup));
}

export type LineupResult = { members: LineupMember[]; spirit: number; output: ReturnType<typeof scoreLineup> };
export type OverallLineup = { lineup: LineupResult; clearShare: number | undefined; bossShare: number | undefined };
type LineupLeaders = Partial<Record<"clear" | "boss", LineupResult>>;
const modes = ["clear", "boss"] as const;
const lineupSearchLimit = 6000;

function recordLineup(leaders: LineupLeaders, spirit: number, output: LineupResult["output"], groups: readonly LineupGroup[]) {
  for (const mode of modes) {
    const previous = leaders[mode];
    const difference = output[mode].output - (previous?.output[mode].output ?? 0);
    if (!previous || difference > 1e-9 || (Math.abs(difference) <= 1e-9 && spirit < previous.spirit)) {
      leaders[mode] = { members: groups.map(group => group.member), spirit, output };
    }
  }
}

// Overall can only come from a lineup that holds its own in at least one mode.
// Keeping that frontier lets us wait for the final Clear and Bossing ceilings.
function recordTradeoff(frontier: LineupResult[], spirit: number, output: LineupResult["output"], groups: readonly LineupGroup[]) {
  const clear = output.clear.output;
  const boss = output.boss.output;
  for (const candidate of frontier) {
    const otherClear = candidate.output.clear.output;
    const otherBoss = candidate.output.boss.output;
    if (otherClear >= clear && otherBoss >= boss && (otherClear > clear || otherBoss > boss || candidate.spirit <= spirit)) return;
  }
  for (let i = frontier.length - 1; i >= 0; i--) {
    if (clear >= frontier[i].output.clear.output && boss >= frontier[i].output.boss.output) frontier.splice(i, 1);
  }
  frontier.push({ members: groups.map(group => group.member), spirit, output });
}

function bestOverall(frontier: readonly LineupResult[], leaders: LineupLeaders) {
  const bestClear = leaders.clear?.output.clear.output ?? 0;
  const bestBoss = leaders.boss?.output.boss.output ?? 0;
  let best: OverallLineup | undefined;
  let bestFloor = -Infinity;
  let bestTotal = -Infinity;
  for (const lineup of frontier) {
    const clearShare = bestClear > 0 ? lineup.output.clear.output / bestClear : undefined;
    const bossShare = bestBoss > 0 ? lineup.output.boss.output / bestBoss : undefined;
    const floor = Math.min(clearShare ?? 1, bossShare ?? 1);
    const total = (clearShare ?? 1) + (bossShare ?? 1);
    if (!best || floor > bestFloor || (floor === bestFloor && (total > bestTotal ||
      (total === bestTotal && lineup.spirit < best.lineup.spirit)))) {
      best = { lineup, clearShare, bossShare };
      bestFloor = floor;
      bestTotal = total;
    }
  }
  return best;
}

export function compareLineups(candidates: readonly Spectre[], budget: number, reservationEfficiency = 0) {
  let checked = 0;
  let complete = true;
  const best: LineupLeaders = {};
  const mixed: LineupLeaders = {};
  const groups = candidates.map(spectre => ({
    spectre, cost: spectreSpiritCost(spectre.spirit, reservationEfficiency), byCount: new Map<number, LineupGroup>(),
  })).filter(({ cost }) => cost <= budget);
  const chosen: LineupGroup[] = [];

  function record(spirit: number) {
    const output = sumOutput(chosen);
    recordLineup(best, spirit, output, chosen);
    if (chosen.length > 1) recordLineup(mixed, spirit, output, chosen);
  }

  function visit(start: number, remaining: number) {
    for (let index = start; index < groups.length && complete; index++) {
      const { spectre, cost, byCount } = groups[index];
      for (let copies = 1; copies * cost <= remaining && complete; copies++) {
        if (checked === lineupSearchLimit) {
          complete = false;
          return;
        }
        let group = byCount.get(copies);
        if (!group) {
          group = buildGroup({ spectre, copies });
          byCount.set(copies, group);
        }
        const left = remaining - copies * cost;
        chosen.push(group);
        checked++;
        record(budget - left);
        visit(index + 1, left);
        chosen.pop();
      }
    }
  }

  // Include the largest single-variant formations even if a broad search hits its limit.
  for (const { spectre, cost, byCount } of groups) {
    const copies = Math.floor(budget / cost);
    const group = buildGroup({ spectre, copies });
    byCount.set(copies, group);
    chosen.push(group);
    record(copies * cost);
    chosen.pop();
  }
  visit(0, budget);
  return { best, mixed, checked, complete };
}

const copySamples = 40;
const pairSearchLimit = 6_000_000;
const trioSearchLimit = 180_000;
const largerSearchLimit = 80_000;

function searchProfile(spectre: Spectre, cost: number, budget: number) {
  const maxCopies = Math.floor(budget / cost);
  const count = Math.min(copySamples, maxCopies);
  const groups = Array.from({ length: count }, (_, i) => {
    const copies = count === 1 ? 1 : 1 + Math.round(i / (count - 1) * (maxCopies - 1));
    return { group: buildGroup({ spectre, copies }), spirit: copies * cost };
  });
  const solo = sumOutput([groups.at(-1)!.group]);
  const single = sumOutput([groups[0].group]);
  return { spectre, groups, cost, solo, single, sampled: maxCopies > count };
}

type SearchProfile = ReturnType<typeof searchProfile>;

export function findBestLineups(candidates: readonly Spectre[], budget: number, reservationEfficiency = 0) {
  const eligible = candidates.map(spectre => ({ spectre, cost: spectreSpiritCost(spectre.spirit, reservationEfficiency) }))
    .filter(({ cost }) => cost <= budget).sort((a, b) => a.cost - b.cost || a.spectre.id.localeCompare(b.spectre.id));
  const solo: LineupLeaders = {};
  const mixed: LineupLeaders = {};
  const soloTradeoffs: LineupResult[] = [];
  const mixedTradeoffs: LineupResult[] = [];
  const profiles: SearchProfile[] = [];
  const signatures = new Set<string>();
  let checked = 0;
  let sampled = false;
  for (const { spectre, cost } of eligible) {
    const profile = searchProfile(spectre, cost, budget);
    const full = profile.groups.at(-1)!;
    recordLineup(solo, full.spirit, profile.solo, [full.group]);
    recordTradeoff(soloTradeoffs, full.spirit, profile.solo, [full.group]);
    checked++;
    sampled ||= profile.sampled;
    // Keep both cheapest forms as a fallback when every affordable mix uses equivalent forms.
    const signature = JSON.stringify([profile.cost, profile.groups.map(({ group }) => [group.packs, group.boss])]);
    if (profiles.length >= 2 && signatures.has(signature)) continue;
    signatures.add(signature);
    profiles.push(profile);
  }

  function recordMix(groups: readonly LineupGroup[], spirit: number) {
    const output = sumOutput(groups);
    recordLineup(mixed, spirit, output, groups);
    recordTradeoff(mixedTradeoffs, spirit, output, groups);
  }

  const shortlist = new Set<SearchProfile>();
  for (const mode of modes) {
    const bySolo = [...profiles].sort((a, b) => b.solo[mode].output - a.solo[mode].output);
    const bySpirit = [...profiles].sort((a, b) => b.single[mode].output / b.cost - a.single[mode].output / a.cost);
    for (const profile of [...bySolo.slice(0, 8), ...bySpirit.slice(0, 5)]) shortlist.add(profile);
  }
  const ordered = [...shortlist, ...profiles.filter(profile => !shortlist.has(profile))];
  let pairs = 0;
  let pairLimitReached = false;
  pairSearch: for (let i = 0; i < ordered.length; i++) {
    for (let j = i + 1; j < ordered.length; j++) {
      for (const first of ordered[i].groups) {
        for (const second of ordered[j].groups) {
          const spirit = first.spirit + second.spirit;
          if (spirit > budget) break;
          if (pairs >= pairSearchLimit) {
            pairLimitReached = true;
            break pairSearch;
          }
          recordMix([first.group, second.group], spirit);
          pairs++;
        }
      }
    }
  }

  function addWinners(pool: Set<SearchProfile>) {
    const ids = new Set(Object.values(mixed).flatMap(lineup => lineup.members.map(({ spectre }) => spectre.id)));
    for (const profile of profiles) if (ids.has(profile.spectre.id)) pool.add(profile);
  }

  const chosen: LineupGroup[] = [];
  function searchBySize(pool: readonly SearchProfile[], size: number, limit: number) {
    // A branch must leave enough Spirit for one copy of every remaining variant.
    const minimumCost: number[][] = [[0, ...Array<number>(size).fill(Infinity)]];
    for (const { cost } of [...pool].reverse()) {
      const tail = minimumCost[0];
      minimumCost.unshift([0, ...tail.slice(1).map((skip, i) => Math.min(skip, cost + tail[i]))]);
    }
    let compared = 0;
    function visit(start: number, slots: number, remaining: number) {
      for (let i = start; i <= pool.length - slots && compared < limit; i++) {
        for (const { group, spirit } of pool[i].groups) {
          if (spirit + minimumCost[i + 1][slots - 1] > remaining || compared >= limit) break;
          chosen.push(group);
          const left = remaining - spirit;
          if (slots === 1) {
            recordMix(chosen, budget - left);
            compared++;
          } else visit(i + 1, slots - 1, left);
          chosen.pop();
        }
      }
    }
    visit(0, size, budget);
    return compared;
  }

  addWinners(shortlist);
  checked += pairs + searchBySize([...shortlist], 3, trioSearchLimit);
  const finalists = new Set([...shortlist].slice(0, 4));
  addWinners(finalists);
  const largerPool = [...finalists];
  let larger = 0;
  for (let size = 4; size <= largerPool.length && larger < largerSearchLimit; size++) {
    larger += searchBySize(largerPool, size, largerSearchLimit - larger);
  }
  const overall = mixedTradeoffs.length ? bestOverall(mixedTradeoffs, mixed) : bestOverall(soloTradeoffs, solo);
  return { solo, mixed, overall, checked: checked + larger, eligible: eligible.length, pairLimited: pairLimitReached || sampled };
}
