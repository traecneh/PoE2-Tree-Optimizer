import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

// Replay the ACT/AO/AMD capture from the same Steam build. Keep only matched
// clips, never the raw animations or game paths outside the summon IDs.
const [tables, capture] = process.argv.slice(2);
if (!capture) throw Error("Usage: node scripts/build-spectre-motion.mjs <tables/English> <evidence.json>");
const read = file => JSON.parse(readFileSync(file, "utf8"));
const table = name => read(join(tables, name + ".json"));
const { actions, actors, build } = read(capture);
const { kits, skills, steamBuild } = read(new URL("../data/spectre-skills.json", import.meta.url));
assert.equal(build, steamBuild);
const animations = table("Animation");
const effects = table("GrantedEffects");
const sets = table("GrantedEffectStatSets");
const stats = table("Stats");
const entries = {};
let matched = 0;
for (const m of table("MonsterVarieties")) {
  const id = m.Id.toLowerCase(), kit = kits[id];
  if (!kit) continue;
  matched++;
  if (m.ACTFiles.length !== 1 || m.AOFiles.length !== 1) continue;
  const act = actions[m.ACTFiles[0]]?.replace(/\/\/[^\n]*/g, "");
  const rig = actors[m.AOFiles[0]];
  if (!act || !rig) continue;
  const timings = {};
  for (const index of m.GrantedEffects) {
    const effect = effects[index], key = effect.Id, skill = skills[key];
    if (!skill || skill.onDeath || skill.secondaryAction || kit.animationCastMs?.[key]) continue;
    const basic = key === "MeleeAtAnimationSpeed";
    const binding = basic ? "Melee" : animations[effect.Animation]?.Id;
    if (!binding || !/^\w+$/.test(binding)) continue;
    const set = sets[effect.StatSet];
    if (!set?.ImplicitStats.some(s => stats[s].Id === "action_attack_or_cast_time_uses_animation_length")) continue;
    // Reject choice lists and multiple stance-specific bindings. "then"
    // describes a sequence, not two simultaneous attacks or an AI weight.
    const found = [...act.matchAll(new RegExp("^\\s*" + binding + "\\s*=\\s*([^;]+;(?:\\s*then\\s+[^;]+;)*)", "gm"))];
    if (found.length !== 1) continue;
    const parts = found[0][1].split(";").slice(0, -1);
    const names = parts.map(p => p.trim().match(/^(?:then\s+)?"([\w-]+)"$/)?.[1]);
    if (!names.every(n => n && rig.lengths[n] > 0)) continue;
    const lengths = names.map(n => rig.lengths[n]);
    if (basic) {
      if (kit.animationCombo || skill.attackSpeedPercent || names.length < 2) continue;
      const hits = names.map(n => rig.patterns[n] ?? []);
      if (!hits.every(windows => windows.length && windows.every((w,i) => w.slot === 0
        && w.start >= 0 && w.end > w.start && w.end <= 1 && (!i || w.start > windows[i-1].end)))) continue;
      // Some windows share an exclusion group. The sequence remains useful
      // for timing, but those windows cannot prove additional hits.
      const contacts = hits.map(windows => windows.some(w => w.exclude != null || w.group != null
        || w.increment === false) ? 1 : windows.length);
      timings[key] = { sequence: lengths, contacts };
    } else if (names.length === 1) {
      const events = rig.events[names[0]] ?? [];
      const event = label => events.some(([name, t]) => name === label && t >= 0 && t <= lengths[0]);
      if (skill.leapMinDistance && skill.cooldownMs && skill.tags.includes("Movement")
        && event("leave_ground") && event("hit_ground")) timings[key] = { jumpMs: lengths[0] };
      if (skill.corruptedBloodDamagePercent && skill.tags.includes("Attack") && !skill.attackHit
        && !skill.attackDamagePercent && event("impact")) timings[key] = { impactMs: lengths[0] };
    }
  }
  if (Object.keys(timings).length) entries[id] = timings;
}
assert.equal(matched, Object.keys(kits).length);
const rows = Object.entries(entries).map(([key, row]) => '    ' + JSON.stringify(key) + ': ' + JSON.stringify(row));
writeFileSync(new URL("../data/spectre-motion.json", import.meta.url),
  '{\n  "steamBuild": ' + steamBuild + ',\n  "entries": {\n' + rows.join(",\n") + '\n  }\n}\n');
console.log("Resolved motion for", rows.length, "of", matched, "summons");
