import { autoSupportRules as rules } from "./spectreSkills";
import { eligibleSupports, gemMask, mechanics, supportCombinations, supportScores, type SearchInput, type SupportSearch } from "./spectreSupportSearch";
import { frenzyEffect, supportOptions } from "./spectreSupports";
import { prepareSupportTrial, scoreSpectre } from "./spectreViability";
import { prepareRecovery, simulateDrain, totalFireResistance, type RecoverySettings } from "./spectreRecovery";

export type CycleSettings = RecoverySettings & {
  soulsPerSecond: number;
  feedSeconds: number;
  lowAtZero: boolean;
};

export const defaultCycle: CycleSettings = {
  fireResistance: "auto", enemyLevel: 80, recoveryAttack: "single",
  soulsPerSecond: 2, feedSeconds: 10, lowAtZero: false,
};

// Non-Companions share one countdown. At expiry all pending minions return.
// A death exactly at expiry begins a fresh wave.
export function revivalWaves(deaths: readonly number[]) {
  const waves: { count: number; due: number }[] = [];
  for (const time of [...deaths].sort((a, b) => a - b)) {
    const wave = waves.at(-1);
    if (!wave || time >= wave.due) waves.push({ count: 1, due: time + rules.revival });
    else {
      wave.count++;
      wave.due = Math.min(time + rules.revival, wave.due + rules.revival / wave.count);
    }
  }
  return waves;
}

// Souls are per minion. Model evenly spaced gains, starting empty. After
// the grace period assume the first loss at the end of one decay interval.
export function soulWindows(rate: number, feedSeconds: number) {
  const { limit, delay, interval } = rules.souls;
  const duration = rules.tecrod.duration;
  const times = new Map<number, number>();
  let souls = 0, last = 0, peak = 0, weighted = 0;
  const advance = (end: number) => {
    const seconds = end - last;
    if (seconds > 0) times.set(souls, (times.get(souls) ?? 0) + seconds);
    weighted += souls * seconds;
    last = end;
  };
  const waitUntil = (end: number) => {
    let loss = last + delay + interval;
    while (souls && loss < end) {
      advance(loss);
      souls--;
      loss += interval;
    }
    advance(end);
  };
  for (let n = 1; rate > 0 && n / rate <= feedSeconds && n / rate < duration; n++) {
    waitUntil(n / rate);
    souls = Math.min(limit, souls + 1);
    peak = Math.max(peak, souls);
  }
  waitUntil(duration);
  return { times, peak, average: weighted / duration };
}

export function cycleTiming(copies: number, fireResistance: number, taken: number, recovery?: Parameters<typeof simulateDrain>[0]) {
  const burn = rules.legion.selfPerSecond * (1 - fireResistance / 100) * (1 + taken / 100);
  const withoutLeech = 1 / burn;
  const { healthy, low, triggered } = recovery ? simulateDrain(recovery, burn) : {
    healthy: withoutLeech * (1 - rules.execute.lowLife), low: withoutLeech * rules.execute.lowLife, triggered: true,
  };
  // When recovery sustains the minion for the sample, both Tecrod and
  // revival are absent. Score just the measured time above and below 35%.
  const undying = triggered ? rules.tecrod.duration : 0;
  const active = healthy + low + undying;
  const total = triggered ? revivalWaves(Array(copies).fill(active))[0].due : active;
  return { healthy, low, triggered, undying, dead: total - active, total, uptime: active / total, withoutLeech, fireResistance };
}

type Rates = { clear: number; boss: number };
export type CycleResult = {
  mask: number; clear: number; boss: number; overall: number;
  output: Rates;
  contact: Rates;
  timing: ReturnType<typeof cycleTiming>;
};
export type CycleComparison = {
  viability: CycleResult; clear: CycleResult; boss: CycleResult; suggested?: CycleResult;
  tested: number; average: number; peak: number;
};

const pinned = gemMask("legion", "tecrod");
export const suggestedCycleMask = gemMask("frenzy2", "muster", "legion", "tecrod", "execute");

// Compare the same set over a complete, synchronized cycle. Each phase
// samples the usual encounter model at that speed. Weight its raw output
// before the score curve. Credit no damage during the shared revival wait.
export function bestCycle(entry: SearchInput, cfg: SupportSearch, settings = defaultCycle): CycleComparison | undefined {
  if (cfg.options.hitsOnly) return;
  const options = supportOptions(0, cfg.types, cfg.options);
  options.conditions = { undying: true, selfLow: true, legionActive: true };
  const candidate = { ...entry, options, movementMode: cfg.movementMode };
  const base = scoreSpectre(candidate, cfg.budget, cfg);
  if (!base.copies || base.basis !== "Extracted skill model") return;
  const pool = eligibleSupports(candidate);
  if (!pool.includes("tecrod") || !pool.includes("legion")) return;
  const shared = base.categories.filter(c => c.label === "Utility" || c.label === "Mobility").reduce((n, c) => n + c.points, 0);
  const { times, average, peak } = soulWindows(settings.soulsPerSecond, settings.feedSeconds);
  const fire = totalFireResistance(entry, settings.fireResistance);
  const recovery = prepareRecovery(entry, cfg.types, settings);
  const trials = new Map<string, ReturnType<typeof prepareSupportTrial>>();
  type Candidate = Omit<CycleResult, "contact">;
  const winners: { merit: number; slots: number; value: Candidate }[] = [];
  let tested = 0, suggested: Candidate | undefined;

  // Reuse the same timeline for output and contact. Only the winning sets
  // need a detailed pass to inspect which rotation won in each phase.
  const averagePhases = (mask: number, timing: Candidate["timing"], contact = false) => {
    const gems = supportOptions(mask, cfg.types).gems!;
    const sample = (undying: boolean, selfLow: boolean, souls = 0) => {
      if (contact) {
        const phase = supportOptions(mask, cfg.types, options);
        phase.conditions = { legionActive: true, undying, selfLow, souls };
        return scoreSpectre({ ...candidate, options: phase }, cfg.budget, cfg).combat.legionContact ?? { clear: 0, boss: 0 };
      }
      const key = [mask & mechanics, undying, selfLow, souls].join("/");
      let trial = trials.get(key);
      if (!trial) {
        const phase = supportOptions(mask & mechanics, cfg.types, options);
        phase.conditions = { legionActive: true, undying, selfLow, souls };
        trial = prepareSupportTrial({ ...candidate, options: phase }, base.copies);
        trials.set(key, trial);
      }
      return trial(gems);
    };
    const healthy = sample(false, false);
    const low = gems.execute ? sample(false, true) : healthy;
    let clear = healthy.clear * timing.healthy + low.clear * timing.low;
    let boss = healthy.boss * timing.healthy + low.boss * timing.low;
    if (timing.triggered) {
      const undying = sample(true, settings.lowAtZero);
      for (const [souls, duration] of times) {
        clear += (souls ? sample(true, settings.lowAtZero, souls) : undying).clear * duration;
      }
      // An isolated boss supplies no kills and no souls.
      boss += undying.boss * timing.undying;
    }
    const duration = contact ? timing.total - timing.dead : timing.total;
    return { clear: clear / duration, boss: boss / duration };
  };
  supportCombinations(pool, (mask, slots) => {
    if ((mask & pinned) !== pinned) return;
    const gems = supportOptions(mask, cfg.types).gems!;
    const timing = cycleTiming(base.copies, fire, frenzyEffect(gems)?.taken ?? 0, recovery?.(gems));
    const output = averagePhases(mask, timing);
    const { merits, ...scores } = supportScores(entry, gems, shared, output);
    const value = { mask, timing, output, ...scores };
    if (mask === suggestedCycleMask) suggested = value;
    for (let i = 0; i < merits.length; i++) {
      const best = winners[i], merit = merits[i];
      if (!best || merit > best.merit || (merit === best.merit && slots < best.slots)) winners[i] = { merit, slots, value };
    }
    tested++;
  });
  if (!tested) return;
  const results = new Map<number, CycleResult>();
  const describe = (value: Candidate) => {
    const { mask, timing } = value;
    const result = results.get(mask) ?? { ...value, contact: averagePhases(mask, timing, true) };
    results.set(mask, result);
    return result;
  };
  return { viability: describe(winners[0].value), clear: describe(winners[1].value), boss: describe(winners[2].value),
    suggested: suggested && describe(suggested), tested, average, peak };
}
