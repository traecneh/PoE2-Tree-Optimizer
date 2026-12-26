import { autoSupportRules, medianProjectileSpeed, supportRules, type CombatSkill } from "./spectreSkills";
import type { CombatOptions } from "./spectreEffects";

// Encounter geometry is a scenario, not extracted AI or a measured map layout.
// Distances are from the caster. Only the spread-out fight adds travel between packs.
export const clearScenarios = [
  { name: "Small pack", targets: 8, weight: 0.25, metres: 8, groups: 1 },
  { name: "Dense pack", targets: 16, weight: 0.35, metres: 12, groups: 1 },
  { name: "Screen", targets: 32, weight: 0.40, metres: 20, groups: 4 },
] as const;
export type ClearScenario = typeof clearScenarios[number];
export const clearWindowSeconds = 5;
// A moving pack can replace individual targets before the encounter ends.
// Two seconds is a scenario assumption, not an extracted monster lifetime.
export const clearTargetSeconds = 2;
export const effectWindow = (ideal?: boolean) => ideal ? clearWindowSeconds : clearTargetSeconds;
export const assumedProjectileSpeed = 20; // m/s before speed modifiers, for travel estimates only.
export const assumedActionRange = 20; // m before spell_maximum_action_distance_+%
export const alternateTimeShare = 0.25;
export const independentShotChance = 0.5;

// A persistent projectile aimed at a target already covered by the volley
// might still encounter a fresh enemy. Average the chance of turnover over
// the remaining encounter, conditional on reaching the first target depth.
function turnover(lifetime: number, travel: number) {
  const window = Math.max(0, clearWindowSeconds - travel);
  const time = Math.min(window, lifetime - travel);
  if (time <= 0) return 0;
  const chance = -Math.expm1(-time / clearTargetSeconds);
  return (time - clearTargetSeconds * chance + (window - time) * chance) / window;
}

// Only redundant first-contact opportunities can be redirected. One more
// independent path may still overlap. Never create a second hit on a target.
export function volleyCoverage(pack: ReturnType<typeof clearProfile>["packs"][number], targets: number, copies: number) {
  const width = pack.targetsPerCast / targets;
  const covered = 1 - (1 - width) ** copies;
  const first = pack.firstContact;
  const unique = 1 - (1 - first) ** copies;
  const unused = Math.max(0, Math.min(1, copies * first) - unique);
  const retry = -Math.expm1(-unused * pack.turnover);
  const recover = (share: number) => share + (1 - share) * retry;
  const eligible = targets * pack.reachable;
  const contacts = eligible * recover(covered);
  let weighted = contacts;
  if (pack.piercePaths) {
    weighted = 0;
    let previous = 0;
    for (const [i, path] of pack.piercePaths.entries()) {
      const current = eligible * recover(1 - (1 - path) ** copies);
      weighted += (current - previous) * Math.max(0, 1 - supportRules.pierceLoss * i);
      previous = current;
    }
  }
  // Invert copy overlap for the lineup builder's per-copy footprint.
  const footprint = retry && copies ? 1 - (1 - width) * (1 - retry) ** (1 / copies) : width;
  return { contacts, weighted, recovered: eligible * (1 - covered) * retry, footprint: footprint * eligible };
}

// Target depth is uniform from zero to D. For cast range R, the average
// approach distance is max(D - R, 0)^2 / (2D). Use that fraction of D as
// lost attack time. This affects engagement, never how far a shot can fly.
export function engagementUptime(scenario: ClearScenario, rangePercent?: number) {
  if (rangePercent === undefined) return 1;
  const range = assumedActionRange * Math.max(0, 1 + rangePercent / 100);
  const gap = Math.max(0, 1 - range / scenario.metres);
  return 1 - gap ** 2 / 2;
}

export function projectileCount(skill: CombatSkill) {
  return skill.projectileOverride ?? Math.max(1, (skill.baseProjectiles ?? 1) + (skill.extraProjectiles ?? 0));
}

export function clearProfile(skill: CombatSkill, options: CombatOptions = {}, allowsExtra = false) {
  const projectile = skill.tags.includes("Projectile");
  const extra = projectile && allowsExtra && skill.projectileOverride === undefined;
  const wildshards = Boolean(options.wildshards && extra && skill.tags.includes("Spell"));
  const multishot = Boolean(options.multishot && extra && !options.wildshards);
  const pierce = Boolean(options.pierce && supportRules.pierce && projectile && !skill.noPierce
    && !skill.projectileBounces && !skill.projectileAlwaysPierces && !skill.fuseMs);
  const splash = Boolean(options.splash && supportRules.meleeSplash && skill.strike
    && skill.tags.includes("Melee") && !projectile);
  // A fuse or ground effect duration is not evidence of a projectile's lifetime.
  const flight = projectile && !skill.fuseMs;
  const phasing = flight && options.phasing;
  const acceleration = flight && options.acceleration && !phasing;
  const speedBonus = phasing ? supportRules.phasingSpeedPercent : acceleration ? supportRules.projectileSpeedPercent : 0;
  const evidence = skill.clearEvidence;
  // The raw DAT unit conversion isn't established. The opt-in comparison
  // preserves relative speeds and anchors the observed median to our estimate.
  const ratio = options.relativeSpeed && evidence?.speed ? evidence.speed / medianProjectileSpeed : 1;
  const speed = assumedProjectileSpeed * ratio * Math.max(0, 1 + ((skill.projectileSpeedPercent ?? 0) + speedBonus) / 100);
  const duration = evidence?.lifetimeMs ?? (skill.monsterSpark ? skill.durationMs : undefined);
  const lifetime = flight && duration ? duration / 1000 : undefined;
  const near = phasing ? supportRules.phasingDistance : 0;
  const shots = projectile ? projectileCount(skill) + (multishot ? supportRules.projectiles : 0) : 1;
  // The game supplies the count, not the number of independent targets.
  // Aimed volleys can reuse a lane. Novas and wandering Spark spread freely.
  const aimedVolley = shots > 1 && !skill.projectileNova && !skill.monsterSpark && !options.idealClear;
  const followUps = projectile ? Math.max(skill.projectileChains ?? 0,
    pierce || skill.projectileAlwaysPierces ? Infinity : (skill.projectilePierces ?? 0)) : 0;
  const radius = Math.max(splash ? 1.5 * (options.gems?.splash ? Math.sqrt(1 + autoSupportRules.splashArea / 100) : 1) : 0, (skill.areaRadiusDecimetres ?? 0) / 10
    * Math.max(0, 1 + (skill.evidence?.radiusPercent ?? 0) / 100));
  const area = Math.PI * radius ** 2;
  const supports = [splash && "Melee splash", multishot && "Multishot II", wildshards && "Wildshards II",
    acceleration && "Projectile Acceleration", phasing && "Phasing", pierce && "Pierce III"].filter(Boolean).join(", ");

  const packs = clearScenarios.map(({ targets, metres }) => {
    const far = flight ? Math.min(metres, speed * (lifetime ?? clearWindowSeconds)) : metres;
    // Uniform target depth along the firing lane. Exclude unreachable enemies
    // even with many copies. An empty lane never creates a hit or Shock.
    const reachable = Math.max(0, far - near) / metres;
    const travel = flight && reachable ? (near + far) / (2 * speed) : 0;
    const neighbours = targets - 1;
    const footprint = 1 + neighbours * -Math.expm1(-area / (4 * neighbours));
    const paths = Math.min(neighbours, followUps);
    function coverage(contacts: number) {
      // Each follow-up has a one-in-two chance of finding the next enemy.
      const miss = 1 - Math.min(1, (2 - 0.5 ** contacts) * footprint / targets);
      // Average misses for a normal volley and a triggered nova BEFORE copy
      // overlap. Replacing a 25% burst with two guaranteed shots overstates coverage.
      const chance = wildshards ? supportRules.wildshardsChance : 0;
      const extraMiss = aimedVolley ? 1 - independentShotChance * (1 - miss) : miss;
      return 1 - miss * extraMiss ** (shots - 1) * (1 - chance + chance * miss ** supportRules.wildshardsProjectiles);
    }
    // A fuse, known effect event and ballistic flight may overlap. Use the
    // longest known delay, with no added penalty on a direct projectile.
    const delay = Math.max((evidence?.impactMs ?? 0) / 1000, evidence?.ballisticTarget ? travel : 0);
    return { targetsPerCast: targets * coverage(paths), travel, reachable, delay,
      firstContact: coverage(0), turnover: lifetime ? turnover(lifetime, travel) : 0,
      piercePaths: pierce ? Array.from({ length: paths + 1 }, (_, i) => coverage(i)) : undefined };
  });
  return { packs, lifetime, flight, multishot, supports, aimedVolley,
    footprintNote: followUps ? "Pack coverage discounts each additional chain or pierce contact"
      : shots > 1 || wildshards ? "Overlapping projectiles count each pack target once per volley"
      : radius ? "Splash coverage uses the impact radius and estimated pack density" : undefined };
}

// The share of a screen spent switching groups is limited by the existing
// movement model. A lingering shot can cover part of this gap, never grant
// another cast or a second hit on a target.
export function screenUptime(uptime: number, scenario: ClearScenario, interval: number, lifetime?: number) {
  if (scenario.groups === 1) return uptime;
  const carry = lifetime ? Math.max(0, 1 - interval / lifetime) : 0;
  const switching = (1 - 1 / scenario.groups) * (1 - uptime);
  return uptime * (1 - switching * (1 - carry));
}
