import { useId, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowDownUp, ChevronDown, CircleGauge, Heart, MapPin, Minus, Plus, Search, Sparkles, Swords } from "lucide-react";
import { ControlTooltip } from "../viewer/ControlTooltip";
import {
  availabilityOptions, catalog, defaultSpectreVisibility, encounterLabel, filterSpectres, groupSpectres, movementLabel, movementLabels,
  parseSpirit, roles, sortOptions, spiritCapacity, visibleEncounters, type Spectre, type SpectreFilters,
} from "./spectreCatalog";
import { medianProjectileSpeed, parseSpectreLevel, persistentDamage, skillHitRanges, skillTypes, type SpectreSkill } from "./spectreSkills";
import { reservationEfficiencyPreset } from "./spectreSpirit";
import { defaultMovementMode, defaultSpiritBudget, movementScenario, scoreSpectre, viabilityLevel, type SpectreViability } from "./spectreViability";
import { bossingScoreRange } from "./spectreBossingRange";
import { ScoringEvidence } from "./ScoringEvidence";
import type { MovementMode } from "./spectreEvidence";
import { SpectreLineup } from "./SpectreLineup";
import { CombatSettings } from "./CombatSettings";
import { GemSummary, PotentialControls, PotentialDetails } from "./SupportedPotential";
import { useSupportedPotential } from "./useSupportedPotential";
import type { CombatOptions } from "./spectreEffects";
import { assumedProjectileSpeed, clearTargetSeconds, clearWindowSeconds } from "./spectreClear";

const number = new Intl.NumberFormat("en");
const hitDamageNumber = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const uptimePercent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 0 });
const spiritPresets = [100, 150, 200, 300, defaultSpiritBudget];
const pageSize = 40;
const scoreColumns = [
  { key: "clear", label: "Clear" },
  { key: "boss", label: "Bossing" },
  { key: "viability", label: "Overall" },
] as const;

const initialFilters = {
  ...defaultSpectreVisibility,
  query: "",
  availability: "all",
  role: "",
  movement: "",
  skillType: "",
  affordable: false,
  sort: "viability",
} satisfies Omit<SpectreFilters, "budget">;

export function Monsters() {
  const [preset] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const goal = params.get("supported");
    return {
      supported: goal === "overall" || goal === "clear" || goal === "boss",
      sort: goal === "clear" || goal === "boss" ? goal : initialFilters.sort,
      efficiency: params.get("efficiency") === String(reservationEfficiencyPreset),
    } as const;
  });
  const [spirit, setSpirit] = useState(String(defaultSpiritBudget));
  const [useEfficiencyPreset, setUseEfficiencyPreset] = useState<boolean>(preset.efficiency);
  const [movementMode, setMovementMode] = useState<MovementMode>(defaultMovementMode);
  const [options, setOptions] = useState<CombatOptions>({});
  const [supported, setSupported] = useState<boolean>(preset.supported);
  const [types, setTypes] = useState(1);
  const [groupNames, setGroupNames] = useState(true);
  const [levelInput, setLevelInput] = useState("65");
  const [filters, setFilters] = useState<Omit<SpectreFilters, "budget">>({ ...initialFilters, sort: preset.sort });
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [page, setPage] = useState(1);
  const resultsTitle = useRef<HTMLHeadingElement>(null);
  const budget = parseSpirit(spirit);
  const scoreBudget = budget ?? defaultSpiritBudget;
  const reservationEfficiency = useEfficiencyPreset ? reservationEfficiencyPreset : 0;
  const spectreLevel = parseSpectreLevel(levelInput);
  const allEntries = useMemo(() => {
    if (scoreBudget === defaultSpiritBudget && !reservationEfficiency && movementMode === defaultMovementMode
      && !Object.values(options).some(Boolean)) return catalog.entries;
    return catalog.entries.map(entry => {
      const candidate = { ...entry, movementMode, options };
      return { ...candidate, viability: scoreSpectre(candidate, scoreBudget, { reservationEfficiency }) };
    });
  }, [scoreBudget, reservationEfficiency, movementMode, options]);
  const goal = filters.sort === "clear" || filters.sort === "boss" ? filters.sort : "viability";
  const { idealClear, relativeSpeed, fullClip, engage, followUp, hitsOnly } = options;
  const config = useMemo(() => ({ budget: scoreBudget, reservationEfficiency, movementMode, types,
    options: { idealClear, relativeSpeed, fullClip, engage, followUp, hitsOnly },
  }), [scoreBudget, reservationEfficiency, movementMode, types, idealClear, relativeSpeed, fullClip, engage, followUp, hitsOnly]);
  const potential = useSupportedPotential(allEntries, supported, goal, config);
  const lineupEntries = useMemo(() => filterSpectres(allEntries, { ...filters, budget }), [allEntries, filters, budget]);
  const entries = useMemo(() => potential.ranked === allEntries ? lineupEntries :
    filterSpectres(potential.ranked, { ...filters, budget }), [potential.ranked, allEntries, lineupEntries, filters, budget]);
  const affordableCount = entries.filter(entry => budget !== undefined && entry.viability.spiritCost <= budget).length;
  const activeOptions = [filters.availability !== initialFilters.availability, filters.role,
    filters.movement, filters.skillType, filters.sort !== initialFilters.sort].filter(Boolean).length;
  const groups = useMemo(() => groupSpectres(entries, groupNames), [entries, groupNames]);
  const pageCount = Math.ceil(groups.length / pageSize);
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
        <label className="monsters-budget-field monsters-stance">
          Movement model
          <select value={movementMode} onChange={event => {
            setMovementMode(event.currentTarget.value as MovementMode);
            setPage(1);
          }}>
            <option value="run">Fastest Available</option>
            <option value="base">Base Speed</option>
            <option value="walk">Slowest Available</option>
          </select>
        </label>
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

    <PotentialControls enabled={supported} goal={goal} types={types} setEnabled={value => { setSupported(value); setPage(1); }}
      setTypes={value => { setTypes(value); setPage(1); }} setGoal={value => setFilter("sort", value)} />
    <CombatSettings supported={supported} options={options} onChange={next => { setOptions(next); setPage(1); }} />
    <SpectreLineup budget={budget} reservationEfficiency={reservationEfficiency} allEntries={allEntries} filteredEntries={lineupEntries}
      movementMode={movementMode} searchKey={JSON.stringify([budget, reservationEfficiency, movementMode, filters, options])}
      visibility={filters} />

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
          <h2 id="spectres-title" ref={resultsTitle} tabIndex={-1}>Spectre rankings</h2>
          <p role="status">{groupNames && <>{number.format(groups.length)} {groups.length === 1 ? "name" : "names"} · </>}{number.format(entries.length)} of {number.format(catalog.entries.length)} variants
            {budget !== undefined ? ` · ${number.format(affordableCount)} fit your budget` : ""}</p>
        </div>
        <div className="monsters-quick-filters" role="group" aria-label="Quick filters">
          <label>
            <input type="checkbox" checked={groupNames} onChange={event => {
              setGroupNames(event.currentTarget.checked);
              setPage(1);
            }} />
            Group variants
          </label>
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
            <input type="checkbox" checked={filters.hideUnverifiedCaptures}
              onChange={event => setFilter("hideUnverifiedCaptures", event.currentTarget.checked)} />
            Hide unverified captures
          </label>
          <label>
            <input type="checkbox" checked={filters.hideSlower}
              onChange={event => setFilter("hideSlower", event.currentTarget.checked)} />
            Hide medium and slower
          </label>
        </div>
      </div>

      <p className="monsters-score-note">
        Level {viabilityLevel} · {scoreBudget} Spirit{reservationEfficiency ? ` · +${reservationEfficiency}% efficiency` : ""}.
        {" "}Overall averages {options.idealClear ? "Ideal" : "Practical"} Clear and Bossing.
        {supported && <> Supports optimized for {goal === "viability" ? "Overall" : goal === "clear" ? "Clear" : "Bossing"}. Open + for gems.</>}
        {movementMode !== "base" && <> Stance uptime is unknown.</>}
        {groupNames && <> Each name shows its first match. Lineups use all matching variants.</>}
      </p>

      {potential.pending ? <div className="monsters-controls potential-progress" role="status">
        {potential.failed ? <>Support search interrupted. <button type="button" onClick={potential.retry}>Retry</button></> : <>
          <progress value={potential.completed} max={catalog.entries.length} aria-label="Support search" />
          Optimizing supports · {potential.completed} of {catalog.entries.length} variants
        </>}
      </div> : entries.length ? <>
        {pageCount > 1 && <PageControls page={page} pageCount={pageCount} location="top" onChange={goToPage} />}
        <div className="monsters-row-grid monsters-column-labels">
          <span>Spectre</span><span>Encounter</span>
          {scoreColumns.map(({ key, label }) => <button type="button" key={key}
            aria-label={`Sort by highest ${label} score`} aria-pressed={filters.sort === key}
            onClick={() => setFilter("sort", key)}>
            {label}
            {filters.sort === key ? <ArrowDown size={13} aria-hidden="true" /> : <ArrowDownUp size={12} aria-hidden="true" />}
          </button>)}
        </div>
        <ul className="monsters-list">
          {groups.slice(offset, offset + pageSize).map(([entry, ...alternates]) => <SpectreRow key={entry.id}
            entry={entry} alternates={alternates} budget={budget} availability={filters.availability} spectreLevel={spectreLevel} />)}
        </ul>
        {pageCount > 1 && <PageControls page={page} pageCount={pageCount} location="bottom" onChange={goToPage} />}
      </> : <div className="monsters-empty">
        <p>No spectres match these filters.</p>
        <button type="button" onClick={() => { setFilters(initialFilters); setGroupNames(true); setPage(1); }}>Reset filters</button>
      </div>}
    </section>

    <footer className="monsters-source">
      <p>Bind Spectre starts at character level 22. Encounter levels are area levels.
        Life and damage are base multipliers. Movement tags describe base speed. Alternate speed groups are estimated from the selected stance.</p>
      <p>{number.format(catalog.coverage.sourceForms)} source forms matched to Steam build {catalog.steamBuild}.
        Bind Spectre eligibility is checked on the wild form. Forms that bind to the same summon share a row.
        “Capture unverified” marks variants under review even when we know their location.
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

type RowProps = {
  entry: Spectre;
  budget: number | undefined;
  availability: SpectreFilters["availability"];
  spectreLevel: number | undefined;
};

function SpectreRow({ alternates, ...props }: RowProps & { alternates?: Spectre[] }) {
  const { entry, availability } = props;
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const [first] = visibleEncounters(entry, availability);
  const { combat, score } = entry.viability;
  const name = [entry.name, entry.variant].filter(Boolean).join(" · ");
  return <li className="monsters-row" data-open={open}>
    <div className="monsters-row-grid">
      <span className="monsters-name">
        <strong>{entry.name}</strong>
        {alternates && alternates.length > 0 && <button type="button" className="monsters-variants"
          aria-label={`${entry.name} variants`} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {alternates.length + 1} variants <ChevronDown size={12} aria-hidden="true" />
        </button>}
        {entry.variant && <small>{entry.variant}</small>}
        {entry.captureUnverified && <small>Capture unverified</small>}
      </span>
      <span className="monsters-encounter">
        <span>{first?.name ?? "Location unverified"}</span>
        {first && <small>{encounterLabel(first)}</small>}
      </span>
      {scoreColumns.map(({ key, label }) => <ScoreCell key={key} label={label}
        score={key === "viability" ? score : combat[key].score} entry={entry} />)}
      <button type="button" className="monsters-expand" aria-label={`${name} details`}
        aria-expanded={open} aria-controls={open ? detailsId : undefined} onClick={() => setOpen(value => !value)}>
        {open ? <Minus size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
      </button>
    </div>
    {open && <div id={detailsId} className="monsters-detail"><SpectreDetails {...props} /></div>}
    {expanded && alternates && alternates.length > 0 && <ul className="monsters-list monsters-alternates">
      {alternates.map(other => <SpectreRow key={other.id} {...props} entry={other} />)}
    </ul>}
  </li>;
}

function ScoreCell({ entry, label, score }: {
  entry: Spectre; label: (typeof scoreColumns)[number]["label"]; score: number;
}) {
  const id = useId();
  const { viability } = entry;
  const { clear, boss } = viability.combat;
  return <span className="monsters-metric" data-score={label}>
    <span className="monsters-metric-label" aria-hidden="true">{label}</span>
    <ControlTooltip id={id} detailsLabel={`${label} ${score}/100`} deferContent
      className={label === "Bossing" ? "monsters-bossing-tip" : "monsters-rating-tip"}
      triggerClassName="monsters-score-trigger" text={
        label === "Bossing" ? <BossingScoreDetails entry={entry} /> :
          <span className="monsters-rating-summary">
            {label === "Overall" ? <>
              <span><span>Clear · 50%</span><strong>{clear.score}</strong></span>
              <span><span>Bossing · 50%</span><strong>{boss.score}</strong></span>
              <span>Rounded average of both scores</span>
              {viability.categories.map(({ label, points, max }) => <span key={label}>
                <span>{label}</span><strong>{points}/{max}</strong>
              </span>)}
            </> : <>
              <span>{clear.packs.every(p => p.skill === clear.skill && p.openingSkill === clear.openingSkill)
                ? [clear.skill, clear.openingSkill].filter(Boolean).join(" + ") : "Skills vary by encounter"}</span>
              {clear.packs.map(pack => <span key={pack.targets}>
                <span>{pack.targets} enemies · {uptimePercent.format(pack.weight)}</span><strong>{pack.score}</strong>
              </span>)}
              <span>{entry.options?.idealClear ? "Ideal" : "Practical"} Clear · weighted output</span>
              <span><span>Pack contacts/s</span><strong>{clear.contactsPerSecond.toFixed(2)}</strong></span>
              {clear.recovered >= .005 && <span><span>From lingering shots</span><strong>{clear.recovered.toFixed(2)}/s</strong></span>}
              <span><span>Attack uptime</span><strong>{uptimePercent.format(clear.attackUptime)}</strong></span>
            </>}
            <GemSummary entry={entry} />
            <span className="monsters-rating-baseline">{viability.copies} fit · {number.format(viability.budget)} Spirit · level {viabilityLevel}</span>
          </span>
      }>
      {score}
      <span className="monsters-meter" aria-hidden="true"><span style={{ width: `${score}%` }} /></span>
    </ControlTooltip>
  </span>;
}

function SpectreDetails({ entry, budget, availability, spectreLevel }: RowProps) {
  const [first, ...otherAreas] = visibleEncounters(entry, availability);
  const { spiritCost } = entry.viability;
  const movement = movementScenario(entry);
  const capacity = budget === undefined ? undefined : spiritCapacity(budget, spiritCost);
  // A timing-only action already appears on the damage card it triggers.
  const skills = entry.kit?.skills ?? [];
  const cards = skills.filter(action => !skills.some(effect =>
    effect.parentAction?.name === action.name && action.name === `${effect.name} (related action)`));
  // Some scored grants have no display name. Surface the selected attack
  // without making generic labels searchable as official skill names.
  for (const scene of [...entry.viability.combat.clear.packs, entry.viability.combat.boss]) {
    for (const [id, label] of [[scene.actionId, scene.skill], [scene.openingActionId, scene.openingSkill],
      ...scene.alternatives.map(a => [a.actionId, a.skill])]) {
      if (!id || !label || !entry.kit) continue;
      const target = entry.kit.linkedEffects?.[id] ?? id;
      const action = entry.kit.combatSkills.find(s => s.id === target);
      if (!action || action.name || cards.some(s => s.id === target)) continue;
      const parentAction = id === target ? undefined : entry.kit.combatSkills.find(s => s.id === id);
      cards.push({ ...action, parentAction, name: label, attackHit: action.attackHit
        || (action.tags.includes("Attack") && (action.attackDamagePercent ?? 0) > 0) });
    }
  }
  return <>
    {entry.potential && <PotentialDetails key={JSON.stringify([entry.id, entry.potential, entry.options, entry.movementMode, entry.viability.budget, entry.viability.reservationEfficiency])} entry={entry} />}
    <div className="monsters-detail-overview">
      <section className="monsters-profile">
        <h3><Heart size={15} aria-hidden="true" /> Base stats</h3>
        <dl className="monsters-values">
          <div><dt>Role</dt><dd>{entry.role}</dd></div>
          <div><dt>Life</dt><dd>{entry.life}%</dd></div>
          <div><dt>Damage</dt><dd>{entry.damage}%</dd></div>
          <div><dt>{movement.mode === "base" ? "Movement" : "Selected speed"}</dt><dd>{movementLabel(entry)} · {movement.speed}</dd></div>
          {movement.mode !== "base" && <div><dt>Base speed</dt><dd>{entry.movementSpeed}</dd></div>}
          <div><dt>Base attack time</dt><dd>{entry.attackTimeMs ? seconds(entry.attackTimeMs) : "Unavailable"}</dd></div>
        </dl>
        {entry.kit?.physicalAttackLifeLeechPercent ? <p>
          Leeches {entry.kit.physicalAttackLifeLeechPercent}% of physical attack damage as life
        </p> : null}
        {entry.movementTags.length > 0 && <p className="monsters-movement-tags">
          {entry.movementTags.map(tag => <code key={tag}>{tag}</code>)}
        </p>}
      </section>
      <section className="monsters-profile">
        <h3><Sparkles size={15} aria-hidden="true" /> Spirit budget</h3>
        <dl className="monsters-values">
          <div><dt>Per copy</dt><dd>{entry.spirit !== spiritCost && <del>{entry.spirit}</del>} {spiritCost} Spirit</dd></div>
          {capacity && budget !== undefined && <>
            <div><dt>Copies that fit</dt><dd>{number.format(capacity.copies)}</dd></div>
            <div><dt>Reserved</dt><dd>{number.format(capacity.copies * spiritCost)} / {number.format(budget)}</dd></div>
            <div><dt>Spirit left</dt><dd>{number.format(budget - capacity.copies * spiritCost)}</dd></div>
            <div><dt>For one more</dt><dd>+{number.format(capacity.forNext)} Spirit</dd></div>
          </>}
        </dl>
        {!capacity && <p>Enter your free Spirit to see how many copies fit.</p>}
        <dl className="monsters-thresholds">
          {[1, 2, 3].map(count => <div key={count}>
            <dt>{count} {count === 1 ? "copy" : "copies"}</dt>
            <dd>{count * spiritCost} Spirit</dd>
          </div>)}
        </dl>
      </section>
      <OverallBreakdown viability={entry.viability} />
    </div>
    <ScoringEvidence entry={entry} />
    <section className="monsters-skills">
      <h3><Swords size={16} aria-hidden="true" /> {entry.potential ? "Base skills" : "Skills"}
        {spectreLevel !== undefined && <span>Level {spectreLevel}</span>}
      </h3>
      {(entry.kit?.additionalProjectilesAllowed || entry.kit?.increasedAreaAllowed) && <p className="monsters-scaling">
        {[entry.kit.additionalProjectilesAllowed && "Can gain additional projectiles",
          entry.kit.increasedAreaAllowed && "Can gain increased area of effect"].filter(Boolean).join(" · ")}
      </p>}
      {cards.length
        ? <ul className="monsters-skill-list">{cards.map(skill => <SkillCard key={skill.id} skill={skill}
          spectreLevel={spectreLevel} monsterDamagePercent={entry.damage}
          baseAttackMs={entry.attackTimeMs} />)}</ul>
        : <p>{entry.skills || "Skill details are unavailable for this variant."}</p>}
    </section>
    <CombatNotes viability={entry.viability} idealClear={entry.options?.idealClear} relativeSpeed={entry.options?.relativeSpeed} />
    <div className="monsters-reference">
      {otherAreas.length > 0 && <section>
        <h3><MapPin size={15} aria-hidden="true" /> Also found in</h3>
        <ul>{otherAreas.map(area => <li key={`${area.name}/${encounterLabel(area)}`}>
          {area.sourceUrl ? <a href={area.sourceUrl} target="_blank" rel="noopener noreferrer">{area.name} ↗</a> : area.name}
          {" · "}{encounterLabel(area)}
        </li>)}</ul>
      </section>}
      <div>
        {first?.sourceUrl && first.sourceUrl !== entry.sourceUrl &&
          <a href={first.sourceUrl} target="_blank" rel="noopener noreferrer">Encounter report ↗</a>}
        <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">Variant reference ↗</a>
      </div>
    </div>
  </>;
}

function BossingScoreDetails({ entry }: { entry: Spectre }) {
  const { budget, copies, spiritCost } = entry.viability;
  const { min, max, scenarios } = bossingScoreRange(entry);
  return <span className="monsters-rating-summary">
    <span><span>Modeled range</span><strong>{min === max ? min : `${min}–${max}`}</strong></span>
    {scenarios.map(({ assumption, score }) => <span key={score}>
      <span>{assumption}</span><strong>{score}</strong>
    </span>)}
    {!copies ? <span>Requires {spiritCost} Spirit per copy.</span>
      : scenarios.length === 0 && <span>Same score across the tested assumptions.</span>}
    <GemSummary entry={entry} />
    <span className="monsters-rating-baseline">{copies} fit · {number.format(budget)} Spirit · level {viabilityLevel}</span>
  </span>;
}

function OverallBreakdown({ viability }: { viability: SpectreViability }) {
  const { clear, boss } = viability.combat;
  return <section className="monsters-profile monsters-breakdown">
    <h3><CircleGauge size={16} aria-hidden="true" /> Overall breakdown <span>{viability.score}/100</span></h3>
    <p>Clear {clear.score} · Bossing {boss.score} · Equal weight</p>
    <dl>{viability.categories.map(category => <div key={category.label}>
      <dt>{category.label}</dt>
      <dd>
        <span className="monsters-meter" aria-hidden="true">
          <span style={{ width: `${100 * category.points / category.max}%` }} />
        </span>
        {category.points}/{category.max}
      </dd>
    </div>)}</dl>
    <p>Level {viabilityLevel} · {viability.copies} {viability.copies === 1 ? "copy" : "copies"} · {viability.basis}</p>
  </section>;
}

function CombatNotes({ viability, idealClear, relativeSpeed }: { viability: SpectreViability; idealClear?: boolean; relativeSpeed?: boolean }) {
  const { clear, boss } = viability.combat;
  return <section className="monsters-combat-notes">
    <h3>Combat estimates</h3>
    <div>
      {viability.categories.map(({ label, reason }) => <div key={label}>
        <strong>{label}</strong>
        <p>{reason}</p>
        {label === "Clear delivery" && <p>{uptimePercent.format(clear.attackUptime)} attack uptime</p>}
        {label === "Boss delivery" && <p>{uptimePercent.format(boss.attackUptime)} attack uptime</p>}
      </div>)}
    </div>
    <section className="monsters-scenarios monsters-clear-packs">
      <table>
        <caption>{idealClear ? "Ideal" : "Practical"} Clear by encounter</caption>
        <thead><tr><th scope="col">Enemies</th><th scope="col">Skills</th><th scope="col">Hits/s</th><th scope="col">Clear</th></tr></thead>
        <tbody>{clear.packs.map(pack => <tr key={pack.targets}>
          <th scope="row">{pack.targets} · {uptimePercent.format(pack.weight)}<small>{pack.name}</small></th>
          <td>{[pack.skill, pack.openingSkill].filter(Boolean).join(" + ")}
            <small>{number.format(pack.interval)} s cycle{pack.openingSkill && pack.openingInterval &&
              ` · ${pack.openingSkill} every ${number.format(pack.openingInterval)} s`}{pack.supports && " · " + pack.supports}</small>
            {pack.alternatives.length > 0 && <small>Also uses {pack.alternatives.map(a => a.skill).join(", ")}</small>}
          </td>
          <td>{pack.contactsPerSecond.toFixed(2)}</td><td>{pack.score}</td>
        </tr>)}</tbody>
      </table>
      <p>Each encounter lasts {clearWindowSeconds} s. The screen includes four groups with travel between them.
        {!idealClear && <> Targets last an estimated {clearTargetSeconds} s for ailments and delayed hits. Cooldowns carry between encounters.</>}</p>
      {clear.packs.some(p => p.flight) && <p>Estimates assume targets out to {clear.packs.map(p => p.metres).join(" / ")} m
        {relativeSpeed ? ` with speed ratios anchored at ${assumedProjectileSpeed} m/s for a raw value of ${medianProjectileSpeed}. Unknown speeds use that estimate.`
          : ` and a base projectile speed of ${assumedProjectileSpeed} m/s.`}</p>}
      {clear.recovered >= .005 && <p>Lingering shots add an estimated {clear.recovered.toFixed(2)} contacts/s by reaching fresh targets. No repeat hits are added.</p>}
    </section>
    {[...new Set(clear.packs.map(pack => pack.footprintNote).filter(Boolean))].map(note => <p key={note}>{note}.</p>)}
    {[clear, boss].map((scene, i) => {
      const share = (amount: number) => uptimePercent.format(amount * (1 + scene.shockBonus) / scene.output);
      const parts = [scene.ignite > 0 && "Ignite " + share(scene.ignite),
        scene.poison > 0 && "Poison " + share(scene.poison),
        scene.persistent > 0 && "Persistent damage " + share(scene.persistent),
        scene.blood > 0 && "Corrupted Blood " + share(scene.blood)].filter(Boolean);
      if (!i && !parts.length) return null;
      return <p key={i}><strong>{i ? "Bossing" : "Clear"}</strong>
        {i === 1 && <> · {scene.skill} · {number.format(scene.interval)} s cycle
          {scene.openingSkill && <> · Combined with {scene.openingSkill}</>}
          {scene.supports && <> · {scene.supports}</>}</>}
        {parts.length > 0 && <> · Estimated output share · {parts.join(" · ")}</>}
      </p>;
    })}
    {(clear.blood > 0 || boss.blood > 0) && <p>Corrupted Blood requires later damage. The estimate assumes enough remaining life and no recovery.</p>}
    {(clear.packs.some(p => p.endsSummon) || boss.endsSummon) && <p>Clear counts the detonation once per copy.</p>}
    {(clear.packs.some(p => p.combo) || boss.combo) && <p>Combo damage uses distinct contact windows and their extracted damage multipliers.</p>}
    {boss.bossFirstContactOnly && <p>Bossing counts one hit per cast when additional hits on the same target are unverified.</p>}
    {(clear.packs.some(p => p.animationTiming) || boss.animationTiming) && <p>Animation-driven cadence uses the clip length when available.</p>}
    {boss.shockBonus > 0 && <p>
      Boss Shock estimate · {hitDamageNumber.format(boss.shockUptime * 100)}% uptime · {hitDamageNumber.format(boss.shockBonus * 100)}% shared damage bonus.
    </p>}
  </section>;
}

const seconds = (milliseconds: number) => `${number.format(milliseconds / 1000)} s`;

function SkillCard({ skill, spectreLevel, monsterDamagePercent, baseAttackMs }: {
  skill: SpectreSkill; spectreLevel: number | undefined; monsterDamagePercent: number; baseAttackMs: number;
}) {
  const ranges = skillHitRanges(skill, monsterDamagePercent, spectreLevel);
  const ongoing = persistentDamage(skill, spectreLevel);
  const attackMs = skill.attackMs ?? (skill.attackHit && !skill.onDeath ? baseAttackMs : undefined);
  const animationCastMs = (skill.parentAction ?? skill).animationCastMs;
  const castMs = animationCastMs ?? skill.parentAction?.castMs ?? (skill.parentAction ? undefined : skill.castMs);
  const cooldown = skill.parentAction?.cooldownMs ?? skill.cooldownMs;
  const metrics = [
    skill.sequenceMs && ["Melee sequence", skill.sequenceMs.map(seconds).join(" → ")],
    skill.sequenceMs && skill.animationHits && ["Contact windows per clip", skill.animationHits.map(h => h.length).join(" / ")],
    skill.jumpMs && ["Leap animation", seconds(skill.jumpMs)],
    skill.leapMinDistance && ["Minimum leap distance", `${skill.leapMinDistance / 10} m`],
    skill.poisonChance && ["Base poison chance", `${skill.poisonChance}%`],
    skill.inferredImpact && ["Damage basis", "Inferred weapon hit"],
    skill.attackDamagePercent !== undefined && ["Attack damage", `${skill.attackDamagePercent}%`],
    !skill.unverifiedCadence && castMs
      && [animationCastMs ? "Animation time" : skill.evidence?.castSpeed ? "Adjusted cast time" : "Base cast time",
        seconds(castMs) + (skill.animationTiming && !animationCastMs ? " · by animation" : "")],
    !skill.parentAction && !animationCastMs && attackMs && ["Base attack time", seconds(attackMs)],
    skill.evidence?.contacts && ["Clear contacts", skill.evidence.contacts.length],
    skill.evidence?.contacts && ["Boss hits counted", 1],
    cooldown && [skill.parentAction ? "Shared cooldown" : "Cooldown", seconds(cooldown)],
    skill.repeatRateUnverified && skill.minimumActionMs && ["Animation contact", seconds(skill.minimumActionMs)],
    skill.storedUses && ["Stored uses", skill.storedUses],
    skill.parentAction?.evidence?.launches && ["Projectiles per action", skill.parentAction.evidence.launches],
    skill.extraProjectiles && ["Additional projectiles", `+${skill.extraProjectiles}`],
    skill.projectileChains && ["Projectile chains", skill.projectileChains],
    skill.projectileBounces && ["Ballistic bounce limit", skill.projectileBounces],
    (skill.projectileAlwaysPierces || skill.projectilePierces) &&
      ["Projectile pierce", skill.projectileAlwaysPierces ? "Always pierces" : (skill.projectilePierces ?? 0)],
    skill.projectileSpeedPercent && ["Base projectile speed modifier", `${skill.projectileSpeedPercent}%`],
    skill.clearEvidence?.speed && ["Projectile speed (raw)", number.format(skill.clearEvidence.speed)],
    skill.clearEvidence?.ballisticTarget && ["Flight", "Ballistic · aimed at location"],
    skill.clearEvidence?.impactMs && ["Impact after effect starts", seconds(skill.clearEvidence.impactMs)],
    skill.durationMs && skill.persistent?.durationMs !== skill.durationMs && ["Base duration", seconds(skill.durationMs)],
    skill.secondaryDurationMs && ["Secondary duration", seconds(skill.secondaryDurationMs)],
    skill.fuseMs && ["Fuse", seconds(skill.fuseMs)],
    skill.release && ["Release in base clip", seconds(skill.release.contactMs)],
    skill.grenadeBlast && !skill.onDeath && ["Boss explosions per throw", "1 · overlap unverified"],
    skill.persistent && ["Effect duration", seconds(skill.persistent.durationMs)],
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
    <div className="monsters-skill-identity">
      <div className="monsters-skill-title"><strong>{skill.name}</strong>{skill.featured && <span>Featured</span>}</div>
      {(skill.tags.length > 0 || skill.onDeath) && <p>{[...skill.tags, ...(skill.onDeath ? ["On death"] : [])].join(" · ")}</p>}
      {skill.parentAction?.name && skill.parentAction.name !== `${skill.name} (related action)` &&
        <p>Triggered by {skill.parentAction.name}</p>}
      {(skill.parentAction ?? skill).evidence?.inferred && <p>Inferred action · one boss hit</p>}
      {skill.unverifiedCadence && <p>Independent cast unverified · Excluded from scores</p>}
      {skill.repeatRateUnverified && <p>AI recast timing unverified · Clear estimate only</p>}
      {skill.endsSummon && <p>Clear counts one detonation per copy · Excluded from sustained Bossing</p>}
    </div>
    {ongoing.length > 0 && <p className="monsters-hit-damage">
      <span>Base damage over time at level {spectreLevel}</span>
      {ongoing.map(({type, perSecond}) => <strong key={type}>{hitDamageNumber.format(perSecond)} {type} per second</strong>)}
    </p>}
    {ranges.length > 0 && <p className="monsters-hit-damage">
      <span>Base hit at level {spectreLevel}</span>
      {ranges.map(({ type, min, max }) => <strong key={type}>
        {`${hitDamageNumber.format(min)}–${hitDamageNumber.format(max)} ${type} damage`}
      </strong>)}
    </p>}
    {metrics.length > 0 && <dl className="monsters-values">{metrics.map(([label, value]) => <div key={`${label}/${value}`}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>)}</dl>}
  </li>;
}
