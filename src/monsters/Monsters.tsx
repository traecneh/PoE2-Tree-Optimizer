import { useId, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { ControlTooltip } from "../viewer/ControlTooltip";
import {
  availabilityOptions, catalog, defaultSpectreVisibility, encounterLabel, filterSpectres, movementLabel, movementLabels,
  parseSpirit, roles, sortOptions, spiritCapacity, visibleEncounters, type Spectre, type SpectreFilters,
} from "./spectreCatalog";
import { parseSpectreLevel, skillHitRanges, skillTypes, type SpectreSkill } from "./spectreSkills";
import { reservationEfficiencyPreset } from "./spectreSpirit";
import { defaultSpiritBudget, scoreSpectre, viabilityLevel, type SpectreViability } from "./spectreViability";
import { bossingScoreRange } from "./spectreBossingRange";
import { SpectreLineup } from "./SpectreLineup";

const number = new Intl.NumberFormat("en");
const hitDamageNumber = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const uptimePercent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 0 });
const spiritPresets = [100, 150, 200, 300, defaultSpiritBudget];
const pageSize = 40;

const initialFilters = {
  ...defaultSpectreVisibility,
  query: "",
  availability: "all",
  role: "",
  movement: "",
  skillType: "",
  affordable: false,
  sort: "encounter",
} satisfies Omit<SpectreFilters, "budget">;

export function Monsters() {
  const [spirit, setSpirit] = useState(String(defaultSpiritBudget));
  const [useEfficiencyPreset, setUseEfficiencyPreset] = useState(false);
  const [levelInput, setLevelInput] = useState("65");
  const [filters, setFilters] = useState<Omit<SpectreFilters, "budget">>(initialFilters);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [page, setPage] = useState(1);
  const resultsTitle = useRef<HTMLHeadingElement>(null);
  const budget = parseSpirit(spirit);
  const scoreBudget = budget ?? defaultSpiritBudget;
  const reservationEfficiency = useEfficiencyPreset ? reservationEfficiencyPreset : 0;
  const spectreLevel = parseSpectreLevel(levelInput);
  const allEntries = useMemo(() => scoreBudget === defaultSpiritBudget && !reservationEfficiency ? catalog.entries
    : catalog.entries.map(entry => ({ ...entry, viability: scoreSpectre(entry, scoreBudget, { reservationEfficiency }) })),
  [scoreBudget, reservationEfficiency]);
  const entries = useMemo(() => filterSpectres(allEntries, { ...filters, budget }), [allEntries, filters, budget]);
  const affordableCount = entries.filter(entry => budget !== undefined && entry.viability.spiritCost <= budget).length;
  const activeOptions = [filters.availability !== initialFilters.availability, filters.role,
    filters.movement, filters.skillType, filters.sort !== initialFilters.sort].filter(Boolean).length;
  const pageCount = Math.ceil(entries.length / pageSize);
  const offset = (page - 1) * pageSize;

  function setFilter<Key extends keyof typeof filters>(key: Key, value: (typeof filters)[Key]) {
    setFilters(current => ({ ...current, [key]: value }));
    setPage(1);
  }

  function setBudget(value: string) {
    setSpirit(value);
    if (filters.affordable || ["viability", "clear", "boss"].includes(filters.sort)) setPage(1);
  }

  function goToPage(next: number) {
    setPage(next);
    resultsTitle.current?.focus({ preventScroll: true });
    resultsTitle.current?.scrollIntoView({ block: "start" });
  }

  return <main className="atlas-overview monsters-page">
    <section className="atlas-overview-panel monsters-intro" aria-labelledby="monsters-title">
      <div>
        <h1 id="monsters-title">Spectres</h1>
        <p>Find spectres across the campaign, maps, and special encounters. Compare what fits your Spirit budget.</p>
      </div>
      <span className="monsters-version" title={`Steam build ${catalog.steamBuild}`}>
        PoE2 {catalog.gameVersion}
      </span>
    </section>

    <section className="atlas-overview-panel monsters-controls monsters-budget-controls" aria-label="Spirit budget and spectre level">
      <div className="monsters-budget">
        <div className="monsters-budget-field">
          <label htmlFor="free-spirit">Free Spirit</label>
          <input id="free-spirit" type="number" min={0} step={1} inputMode="numeric"
            value={spirit} onChange={event => setBudget(event.currentTarget.value)}
            aria-describedby="monsters-budget-note" aria-invalid={spirit !== "" && budget === undefined} />
        </div>
        <div className="monsters-presets" role="group" aria-label="Spirit presets">
          {spiritPresets.map(amount => <button key={amount} type="button"
            aria-pressed={budget === amount} onClick={() => setBudget(String(amount))}>{amount}</button>)}
        </div>
        <div className="monsters-budget-field">
          <label htmlFor="spectre-level">Spectre level</label>
          <input id="spectre-level" type="number" min={1} max={100} step={1} inputMode="numeric"
            value={levelInput} onChange={event => setLevelInput(event.currentTarget.value)}
            aria-describedby="monsters-budget-note" aria-invalid={spectreLevel === undefined} />
        </div>
        <div className="monsters-quick-filters monsters-reservation">
          <label title="Models 22% from passives, 8% from a helmet suffix, and 10% from a belt suffix">
            <input type="checkbox" checked={useEfficiencyPreset} onChange={event => {
              setUseEfficiencyPreset(event.currentTarget.checked);
              setPage(1);
            }} />
            +{reservationEfficiencyPreset}% reservation efficiency
          </label>
        </div>
        <p id="monsters-budget-note">
          {spectreLevel === undefined ? "Enter a whole spectre level from 1 to 100."
            : spirit !== "" && budget === undefined ? "Enter a whole number of Spirit, starting at zero."
              : "Enter free Spirit after other reservations. Spectre level sets the damage shown on skill cards."}
        </p>
      </div>
    </section>

    <SpectreLineup budget={budget} reservationEfficiency={reservationEfficiency} filteredEntries={entries}
      searchKey={JSON.stringify([budget, reservationEfficiency, filters])}
      hideUnverified={filters.hideUnverified} hideSlower={filters.hideSlower} />

    <section className="atlas-overview-panel monsters-controls" aria-label="Spectre catalog filters">
      <div className="monsters-filters" role="search" aria-label="Filter spectres">
        <label className="monsters-query">
          Search spectres
          <span>
            <Search size={16} aria-hidden="true" />
            <input type="search" placeholder="Name, zone, or skill" value={filters.query}
              onChange={event => setFilter("query", event.currentTarget.value)} />
          </span>
        </label>
        <button type="button" className="monsters-filter-toggle" aria-expanded={optionsOpen}
          aria-controls="spectre-filter-options" onClick={() => setOptionsOpen(open => !open)}>
          Filters{activeOptions ? ` (${activeOptions})` : ""} <ChevronDown size={15} aria-hidden="true" />
        </button>
        <div className="monsters-filter-options" id="spectre-filter-options" data-open={optionsOpen}>
          <label>
            Availability
            <select value={filters.availability}
              onChange={event => setFilter("availability", event.currentTarget.value as SpectreFilters["availability"])}>
              {Object.entries(availabilityOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            Role
            <select value={filters.role} onChange={event => setFilter("role", event.currentTarget.value)}>
              <option value="">Any role</option>
              {roles.map(role => <option key={role}>{role}</option>)}
            </select>
          </label>
          <label>
            Movement
            <select value={filters.movement} onChange={event => setFilter("movement", event.currentTarget.value)}>
              <option value="">Any speed</option>
              {movementLabels.map(label => <option key={label}>{label}</option>)}
            </select>
          </label>
          <label>
            Skill type
            <select value={filters.skillType}
              onChange={event => setFilter("skillType", event.currentTarget.value as SpectreFilters["skillType"])}>
              <option value="">Any skill</option>
              {Object.entries(skillTypes).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            Sort by
            <select value={filters.sort}
              onChange={event => setFilter("sort", event.currentTarget.value as SpectreFilters["sort"])}>
              {Object.entries(sortOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
      </div>
    </section>

    <section className="atlas-overview-panel monsters-results" aria-labelledby="spectres-title">
      <div className="monsters-results-heading">
        <div>
          <h2 id="spectres-title" ref={resultsTitle} tabIndex={-1}>Spectre catalog</h2>
          <p role="status">{number.format(entries.length)} of {number.format(catalog.entries.length)} variants
            {budget !== undefined ? ` · ${number.format(affordableCount)} fit your budget` : ""}</p>
        </div>
        <div className="monsters-quick-filters" role="group" aria-label="Quick filters">
          <label>
            <input type="checkbox" checked={filters.affordable} disabled={budget === undefined}
              onChange={event => setFilter("affordable", event.currentTarget.checked)} />
            Affordable only
          </label>
          <label>
            <input type="checkbox" checked={filters.hideUnverified}
              onChange={event => setFilter("hideUnverified", event.currentTarget.checked)} />
            Hide unverified locations
          </label>
          <label>
            <input type="checkbox" checked={filters.hideSlower}
              onChange={event => setFilter("hideSlower", event.currentTarget.checked)} />
            Hide medium and slower
          </label>
        </div>
      </div>

      <p className="monsters-score-note">
        Scores compare same-variant lineups at level {viabilityLevel} and {scoreBudget} free Spirit
        {reservationEfficiency ? ` with +${reservationEfficiency}% reservation efficiency` : ""}.
      </p>

      {entries.length ? <>
        {pageCount > 1 && <PageControls page={page} pageCount={pageCount} location="top" onChange={goToPage} />}
        <div className="monsters-row-grid monsters-column-labels" aria-hidden="true">
          <span>Spectre</span><span>Encounter</span><span>Spirit</span><span>Life</span>
          <span>Damage</span><span>Budget fits</span><span>Viability</span><span>Clear</span><span>Bossing</span><span />
        </div>
        <ul className="monsters-list">
          {entries.slice(offset, offset + pageSize).map(entry => <SpectreRow key={entry.id}
            entry={entry} budget={budget} availability={filters.availability} spectreLevel={spectreLevel} />)}
        </ul>
        {pageCount > 1 && <PageControls page={page} pageCount={pageCount} location="bottom" onChange={goToPage} />}
      </> : <div className="monsters-empty">
        <p>No spectres match these filters.</p>
        <button type="button" onClick={() => { setFilters(initialFilters); setPage(1); }}>Reset filters</button>
      </div>}
    </section>

    <footer className="monsters-source">
      <p>Bind Spectre starts at character level 22. Encounter levels are area levels.
        Life and damage are base multipliers. Listed movement is a data tag.</p>
      <p>{number.format(catalog.coverage.sourceForms)} source forms matched to Steam build {catalog.steamBuild}.
        Bind Spectre eligibility is checked on the wild form. Forms that bind to the same summon share a row.
        Base Spirit uses the reservation formula from the installed Steam client.</p>
      <p>Skill details use the summoned form’s game data. They cover named and reviewed skills.
        Damage ranges estimate one base hit before supports, combat modifiers, and target mitigation.</p>
      <p>Community-reported locations link to their sources.</p>
      {catalog.coverage.bindingConflicts.length ? <p>
        Binding is unverified for {catalog.coverage.bindingConflicts.join(", ")} because the sources disagree.
      </p> : null}
      <a href="https://poe2db.tw/us/Bind_Spectre" target="_blank" rel="noopener noreferrer">Bind Spectre gem data ↗</a>
    </footer>
  </main>;
}

function PageControls({ page, pageCount, location, onChange }: {
  page: number; pageCount: number; location: "top" | "bottom"; onChange: (page: number) => void;
}) {
  return <nav className="monsters-pagination" aria-label={`Spectre result pages (${location})`}>
    <button type="button" disabled={page === 1} onClick={() => onChange(page - 1)}>Previous</button>
    <span>Page {page} of {pageCount}</span>
    <button type="button" disabled={page === pageCount} onClick={() => onChange(page + 1)}>Next</button>
  </nav>;
}

function SpectreRow({ entry, budget, availability, spectreLevel }: {
  entry: Spectre; budget: number | undefined; availability: SpectreFilters["availability"];
  spectreLevel: number | undefined;
}) {
  const [first, ...otherAreas] = visibleEncounters(entry, availability);
  const { spiritCost } = entry.viability;
  const capacity = budget === undefined ? undefined : spiritCapacity(budget, spiritCost);
  const speed = movementLabel(entry);
  const featuredSkill = entry.kit?.skills.find(skill => skill.featured);
  const shownSkill = featuredSkill?.name === entry.variant ? undefined : featuredSkill?.name;
  return <li className="monsters-row">
    <details>
      <summary className="monsters-row-grid">
        <span className="monsters-name">
          <strong>{entry.name}{entry.variant ? <span className="monsters-variant"> · {entry.variant}</span> : null}</strong>
          <small>{entry.role} · {speed}{shownSkill ? ` · ${shownSkill}` : ""}</small>
        </span>
        <span className="monsters-encounter">
          <span>{first?.name ?? "Location unverified"}</span>
          {first && <small>{encounterLabel(first)}</small>}
        </span>
        <span className="monsters-metric monsters-spirit">
          <span className="monsters-metric-label">Spirit</span><strong>{spiritCost}</strong>
        </span>
        <span className="monsters-metric">
          <span className="monsters-metric-label">Base life</span><strong>{entry.life}%</strong>
        </span>
        <span className="monsters-metric">
          <span className="monsters-metric-label">Base damage</span><strong>{entry.damage}%</strong>
        </span>
        <span className="monsters-metric monsters-fit" data-fits={capacity !== undefined && capacity.copies > 0}>
          <span className="monsters-metric-label">Budget fits</span>
          <strong>{capacity ? `${number.format(capacity.copies)} ×` : "—"}</strong>
          {capacity ? <small>{number.format(capacity.forNext)} more for +1</small> : null}
        </span>
        <span className="monsters-metric monsters-lineup-viability">
          <span className="monsters-metric-label" aria-hidden="true">Viability</span>
          <ViabilityScore viability={entry.viability} />
        </span>
        <span className="monsters-metric">
          <span className="monsters-metric-label">Clear</span><strong>{entry.viability.combat.clear.score}</strong>
        </span>
        <span className="monsters-metric">
          <span className="monsters-metric-label" aria-hidden="true">Bossing</span>
          <BossingScore entry={entry} />
        </span>
        <ChevronDown className="monsters-expand" size={17} aria-hidden="true" />
      </summary>
      <div className="monsters-detail">
        <div>
          <h3>Base stats</h3>
          <p>Base movement {entry.movementSpeed} · Base attack time {entry.attackTimeMs / 1000} s</p>
          {entry.kit?.physicalAttackLifeLeechPercent ? <p>
            Leeches {entry.kit.physicalAttackLifeLeechPercent}% of physical attack damage as life
          </p> : null}
          {entry.movementTags.length ? <p className="monsters-movement-tags">
            {entry.movementTags.map(tag => <code key={tag}>{tag}</code>)}
          </p> : null}
        </div>
        <div>
          <h3>Spirit thresholds</h3>
          {spiritCost !== entry.spirit && <p>Base reservation {entry.spirit} Spirit per copy</p>}
          <dl className="monsters-thresholds">
            {[1, 2, 3].map(count => <div key={count}>
              <dt>{count} {count === 1 ? "copy" : "copies"}</dt>
              <dd>{count * spiritCost} Spirit</dd>
            </div>)}
          </dl>
        </div>
        {otherAreas.length ? <div>
          <h3>Also found in</h3>
          <ul>{otherAreas.map(area => <li key={`${area.name}/${encounterLabel(area)}`}>
            {area.sourceUrl ? <a href={area.sourceUrl} target="_blank" rel="noopener noreferrer">{area.name} ↗</a> : area.name}
            {" · "}{encounterLabel(area)}
          </li>)}</ul>
        </div> : null}
        <div className="monsters-reference">
          {first?.sourceUrl && first.sourceUrl !== entry.sourceUrl ? <p>
            <a href={first.sourceUrl} target="_blank" rel="noopener noreferrer">Encounter report ↗</a>
          </p> : null}
          <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">Variant reference ↗</a>
        </div>
        <ViabilityBreakdown viability={entry.viability} />
        <div className="monsters-skills">
          <h3>Skills</h3>
          {(entry.kit?.additionalProjectilesAllowed || entry.kit?.increasedAreaAllowed) && <p className="monsters-scaling">
            {[entry.kit.additionalProjectilesAllowed && "Can gain additional projectiles",
              entry.kit.increasedAreaAllowed && "Can gain increased area of effect"].filter(Boolean).join(" · ")}
          </p>}
          {entry.kit?.skills.length
            ? <ul className="monsters-skill-list">{entry.kit.skills.map(skill => <SkillCard key={skill.id} skill={skill}
              spectreLevel={spectreLevel} monsterDamagePercent={entry.damage} baseAttackMs={entry.attackTimeMs} />)}</ul>
            : <p>{entry.skills || "Skill details are unavailable for this variant."}</p>}
        </div>
      </div>
    </details>
  </li>;
}

function attackUptimeSummary({ combat }: SpectreViability) {
  return `Clear ${uptimePercent.format(combat.clear.attackUptime)} · Bossing ${uptimePercent.format(combat.boss.attackUptime)}`;
}

function ViabilityScore({ viability }: { viability: SpectreViability }) {
  const id = useId();
  return <ControlTooltip id={id} detailsLabel={`Viability ${viability.score}/100`} deferContent
    className="monsters-viability-tip" triggerClassName="monsters-score-trigger" text={
      <span className="monsters-viability-summary">
        {viability.categories.map(({ label, points, max }) => <span key={label}>
          <span>{label}</span><strong>{points}/{max}</strong>
        </span>)}
        <span><span>Uptime</span><strong>{attackUptimeSummary(viability)}</strong></span>
        <span className="monsters-viability-baseline">{viability.copies} fit · {viability.budget} Spirit · level {viabilityLevel}</span>
        <span>{viability.basis}</span>
      </span>
    }>{viability.score}</ControlTooltip>;
}

function BossingScore({ entry }: { entry: Spectre }) {
  const id = useId();
  const score = entry.viability.combat.boss.score;
  return <ControlTooltip id={id} detailsLabel={`Bossing ${score}/100`} deferContent
    className="monsters-bossing-tip" triggerClassName="monsters-score-trigger"
    text={<BossingScoreDetails entry={entry} />}>{score}</ControlTooltip>;
}

function BossingScoreDetails({ entry }: { entry: Spectre }) {
  const { budget, copies, spiritCost } = entry.viability;
  const { min, max, scenarios } = bossingScoreRange(entry);
  return <span className="monsters-viability-summary">
    <span><span>Modeled range</span><strong>{min === max ? min : `${min}–${max}`}</strong></span>
    {scenarios.map(({ assumption, score }) => <span key={score}>
      <span>{assumption}</span><strong>{score}</strong>
    </span>)}
    {!copies ? <span>Requires {spiritCost} Spirit per copy.</span>
      : scenarios.length === 0 && <span>Same score across the tested assumptions.</span>}
    <span className="monsters-viability-baseline">{copies} fit · {number.format(budget)} Spirit · level {viabilityLevel}</span>
  </span>;
}

function ViabilityBreakdown({ viability }: { viability: SpectreViability }) {
  return <div className="monsters-viability">
    <h3>Viability breakdown <span>{viability.score}/100</span></h3>
    <p>Level {viabilityLevel} · {viability.copies} copies · {viability.basis}.</p>
    <p>Estimated attack uptime after travel · {attackUptimeSummary(viability)}.</p>
    {viability.combat.clear.footprintNote && <p>{viability.combat.clear.footprintNote}.</p>}
    {(viability.combat.clear.endsSummon || viability.combat.boss.endsSummon) && <p>Clear counts the detonation once per copy.</p>}
    {(viability.combat.clear.combo || viability.combat.boss.combo) && <p>Combo damage uses distinct contact windows and their extracted damage multipliers.</p>}
    {viability.combat.boss.bossFirstContactOnly && <p>Bossing counts one hit per cast when additional hits on the same target are unverified.</p>}
    {(viability.combat.clear.animationTiming || viability.combat.boss.animationTiming) && <p>Animation-driven cadence uses the clip length when available.</p>}
    {viability.combat.boss.shockBonus > 0 && <p>
      Boss Shock estimate {hitDamageNumber.format(viability.combat.boss.shockUptime * 100)}% uptime · {hitDamageNumber.format(viability.combat.boss.shockBonus * 100)}% shared damage bonus.
    </p>}
    <dl>{viability.categories.map(category => <div key={category.label}>
      <dt>{category.label}</dt>
      <dd>{category.points}/{category.max} <span>{category.reason}</span></dd>
    </div>)}</dl>
  </div>;
}

const seconds = (milliseconds: number) => `${number.format(milliseconds / 1000)} s`;

function SkillCard({ skill, spectreLevel, monsterDamagePercent, baseAttackMs }: {
  skill: SpectreSkill; spectreLevel: number | undefined; monsterDamagePercent: number; baseAttackMs: number;
}) {
  const ranges = skillHitRanges(skill, monsterDamagePercent, spectreLevel);
  const attackMs = skill.attackMs ?? (skill.attackHit && !skill.onDeath ? baseAttackMs : undefined);
  const animationCastMs = (skill.parentAction ?? skill).animationCastMs;
  const castMs = animationCastMs ?? (skill.parentAction ? undefined : skill.castMs);
  const cooldown = skill.parentAction?.cooldownMs ?? skill.cooldownMs;
  const metrics = [
    skill.attackDamagePercent !== undefined && ["Attack damage", `${skill.attackDamagePercent}%`],
    !skill.unverifiedCadence && castMs
      && [animationCastMs ? "Animation cast time" : "Base cast time",
        seconds(castMs) + (skill.animationTiming && !animationCastMs ? " · by animation" : "")],
    !skill.parentAction && attackMs && ["Base attack time", seconds(attackMs)],
    cooldown && [skill.parentAction ? "Shared cooldown" : "Cooldown", seconds(cooldown)],
    skill.repeatRateUnverified && skill.minimumActionMs && ["Animation contact", seconds(skill.minimumActionMs)],
    skill.storedUses && ["Stored uses", skill.storedUses],
    skill.extraProjectiles && ["Additional projectiles", `+${skill.extraProjectiles}`],
    skill.projectileChains && ["Projectile chains", skill.projectileChains],
    skill.projectileBounces && ["Ballistic bounce limit", skill.projectileBounces],
    (skill.projectileAlwaysPierces || skill.projectilePierces) &&
      ["Projectile pierce", skill.projectileAlwaysPierces ? "Always pierces" : (skill.projectilePierces ?? 0)],
    skill.projectileSpeedPercent && ["Base projectile speed modifier", `${skill.projectileSpeedPercent}%`],
    skill.durationMs && ["Base duration", seconds(skill.durationMs)],
    skill.secondaryDurationMs && ["Secondary duration", seconds(skill.secondaryDurationMs)],
    skill.fuseMs && ["Fuse", seconds(skill.fuseMs)],
    skill.areaRadiusDecimetres && ["Base radius", `${skill.areaRadiusDecimetres / 10} m`],
    skill.extraReachDecimetres && ["Extra attack reach", `${skill.extraReachDecimetres / 10} m`],
    skill.increasedShockChancePercent && ["Increased shock chance", `${skill.increasedShockChancePercent}%`],
    skill.oilMovementPercent && ["Oil movement speed", `${skill.oilMovementPercent}%`],
    skill.oilExposurePercent && ["Elemental Exposure", `−${skill.oilExposurePercent}% resistances`],
    skill.corruptedBloodStacks && ["Corrupted Blood on hit", `${skill.corruptedBloodStacks} ${skill.corruptedBloodStacks === 1 ? "stack" : "stacks"}`],
    skill.corruptedBloodDamagePercent && ["Corrupted Blood on hit", `${skill.corruptedBloodDamagePercent}% of hit damage`],
    skill.corruptedBloodDurationMs && ["Corrupted Blood duration", seconds(skill.corruptedBloodDurationMs)],
    ...(skill.conversion?.map(({ from, to, percent }) => ["Damage conversion", `${percent}% ${from} to ${to}`]) ?? []),
  ].filter((value): value is [string, string | number] => Array.isArray(value));

  return <li className="monsters-skill-card">
    <strong>{skill.name}</strong>
    {(skill.tags.length > 0 || skill.onDeath) && <p>{[...skill.tags, ...(skill.onDeath ? ["On death"] : [])].join(" · ")}</p>}
    {skill.parentAction?.name && <p>Triggered by {skill.parentAction.name}</p>}
    {skill.unverifiedCadence && <p>Independent cast unverified · Excluded from viability</p>}
    {skill.repeatRateUnverified && <p>AI recast timing unverified · Clear estimate only</p>}
    {skill.endsSummon && <p>Clear counts one detonation per copy · Excluded from sustained Bossing</p>}
    {ranges.length > 0 && <p className="monsters-hit-damage">
      <span>Base hit at level {spectreLevel}</span>
      {ranges.map(({ type, min, max }) => <strong key={type}>
        {`${hitDamageNumber.format(min)}–${hitDamageNumber.format(max)} ${type} damage`}
      </strong>)}
    </p>}
    {metrics.length > 0 && <dl>{metrics.map(([label, value]) => <div key={`${label}/${value}`}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>)}</dl>}
  </li>;
}
