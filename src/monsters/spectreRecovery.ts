import { autoSupportRules as rules, leechResistanceAt, minionLifeAt, type RecoveryAttack, type RecoveryClip } from "./spectreSkills";
import type { SearchInput } from "./spectreSupportSearch";
import { executeFactor, supportedHit, supportedSpeed, type SupportSet } from "./spectreSupports";
import { hitAverages, spectreDamageMultiplier, viabilityLevel } from "./spectreViability";

export const recoveryWindow = 120;

export type RecoverySettings = {
  fireResistance: number | "auto";
  enemyLevel: number;
  recoveryAttack: RecoveryAttack | "off";
};

export function totalFireResistance(entry: SearchInput, selection: RecoverySettings["fireResistance"]) {
  const base = entry.kit?.fireResistance ?? 0;
  // A manual value already includes the gem. Use the usual cap in auto mode.
  return selection === "auto" ? Math.min(75, base + rules.legion.fireResistance) : selection;
}

export function leechAmount(physical: number, total: number, fraction: number) {
  // A mixed hit reaching the cap retains its physical share. No leech from
  // extra elemental/chaos damage, Ignite, nearby targets, or other copies.
  return physical * fraction * (total > rules.leech.cap ? rules.leech.cap / total : 1);
}

type RecoveryInput = {
  life: number;
  clip: RecoveryClip;
  speed: number;
  hit: { physical: number; total: number };
  fraction: number;
  gems: SupportSet;
};

// Integrate between individual hits and leech expiries. Only the strongest
// active instance recovers life. A full heal immediately clears all instances.
// Low Life can be crossed more than once as hits land during self-burn.
export function simulateDrain(input: RecoveryInput, burnFraction: number) {
  const { life, clip, speed, hit, fraction, gems } = input;
  const burn = life * burnFraction;
  const threshold = rules.execute.lowLife * life;
  const execute = executeFactor(gems, { selfLow: true });
  let hp = life, now = 0, low = 0;
  let active: { rate: number; end: number }[] = [];

  function advance(to: number) {
    while (now < to) {
      active = active.filter(stream => stream.end > now);
      let recovery = 0, end = to;
      for (const stream of active) {
        recovery = Math.max(recovery, stream.rate);
        end = Math.min(end, stream.end);
      }
      const loss = burn - recovery;
      const duration = end - now;
      const next = hp - loss * duration;
      const dies = next <= 0;
      const fills = next >= life && loss < 0;
      const dt = dies ? hp / loss : fills ? (life - hp) / -loss : duration;
      if (loss > 0) low += Math.max(0, dt - Math.max(0, (hp - threshold) / loss));
      else if (hp <= threshold) low += loss < 0 ? Math.min(dt, (threshold - hp) / -loss) : dt;
      if (dies) {
        now += dt;
        hp = 0;
        return;
      }
      if (fills) {
        hp = life;
        now += dt;
        active = [];
      } else {
        hp = next;
        now = end;
      }
    }
  }

  let rage = 0;
  while (now < recoveryWindow && hp > 0) {
    // One Rage gain per connected action, never per contact or target.
    const gain = gems.rage && rage < rules.maxRage;
    const rate = speed * (gain ? 1 + rules.rageSpeed / 100 : 1);
    const interval = Math.max(0.5, clip.seconds / rate);
    const start = now;
    for (const offset of clip.contacts) {
      const at = start + offset * interval / clip.seconds;
      if (at >= recoveryWindow) break;
      advance(at);
      if (hp <= 0) break;
      const scalar = clip.damage * (1 + rage / 100) * (hp <= threshold ? execute : 1);
      const amount = leechAmount(hit.physical * scalar, hit.total * scalar, fraction);
      active.push({ rate: amount / rules.leech.seconds, end: now + rules.leech.seconds });
    }
    if (hp <= 0) break;
    if (gain) rage = Math.min(rules.maxRage, rage + rules.rage);
    advance(Math.min(recoveryWindow, start + interval));
  }
  return { healthy: now - low, low, triggered: hp <= 0 };
}

// A recovery scenario is independent of the monster's unknown AI rotation.
// Use the same supported physical hit, speed and Spectre bonus as combat.
// The zero-life toggle never affects whether the minion gets there.
export function prepareRecovery(entry: SearchInput, types: number, settings: RecoverySettings) {
  const leech = entry.kit?.physicalAttackLifeLeechPercent;
  if (!leech || settings.recoveryAttack === "off") return;
  const clip = entry.kit?.recoveryAttacks?.[settings.recoveryAttack];
  const attack = entry.kit?.combatSkills.find(s => s.id === "MASExtraAttackDistance6");
  if (!clip || !attack) return;
  const life = minionLifeAt(entry.life, viabilityLevel);
  const fraction = leech / 100 * (1 - leechResistanceAt(settings.enemyLevel));
  const base = hitAverages(attack, entry.damage);
  return (gems: SupportSet): RecoveryInput => {
    const speed = supportedSpeed(attack, { rapid: gems.rapid, gems });
    const hit = supportedHit(base, true, gems, types);
    return { life, clip, fraction, speed, gems, hit: {
      physical: hit.physical * spectreDamageMultiplier, total: hit.total * spectreDamageMultiplier,
    } };
  };
}
