import { useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import {
  availabilityOptions, catalog, encounterLabel, filterSpectres, movementLabel, movementLabels,
  parseSpirit, roles, sortOptions, spiritCapacity, visibleEncounters, type Spectre, type SpectreFilters,
} from "./spectreCatalog";

const number = new Intl.NumberFormat("en");
const spiritPresets = [60, 100, 150, 200];
const pageSize = 40;

const initialFilters = {
  query: "",
  availability: "all",
  role: "",
  movement: "",
  affordable: false,
  sort: "encounter",
} satisfies Omit<SpectreFilters, "budget">;

export function Monsters() {
  const [spirit, setSpirit] = useState("100");
  const [filters, setFilters] = useState<Omit<SpectreFilters, "budget">>(initialFilters);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [page, setPage] = useState(1);
  const resultsTitle = useRef<HTMLHeadingElement>(null);
  const budget = parseSpirit(spirit);
  const entries = useMemo(() => filterSpectres(catalog.entries, { ...filters, budget }), [filters, budget]);
  const affordableCount = entries.filter(entry => budget !== undefined && entry.spirit <= budget).length;
  const activeOptions = [filters.availability !== initialFilters.availability, filters.role,
    filters.movement, filters.sort !== initialFilters.sort].filter(Boolean).length;
  const pageCount = Math.ceil(entries.length / pageSize);
  const offset = (page - 1) * pageSize;

  function setFilter<Key extends keyof typeof filters>(key: Key, value: (typeof filters)[Key]) {
    setFilters(current => ({ ...current, [key]: value }));
    setPage(1);
  }

  function setBudget(value: string) {
    setSpirit(value);
    if (filters.affordable) setPage(1);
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

    <section className="atlas-overview-panel monsters-controls" aria-label="Spirit budget and spectre filters">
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
        <p id="monsters-budget-note">
          {spirit !== "" && budget === undefined
            ? "Enter a whole number of Spirit, starting at zero."
            : "Use the Spirit left after your other reservations. Counts use base reservation."}
        </p>
      </div>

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
        <label className="monsters-affordable">
          <input type="checkbox" checked={filters.affordable} disabled={budget === undefined}
            onChange={event => setFilter("affordable", event.currentTarget.checked)} />
          Affordable only
        </label>
      </div>

      {entries.length ? <>
        {pageCount > 1 && <PageControls page={page} pageCount={pageCount} location="top" onChange={goToPage} />}
        <div className="monsters-row-grid monsters-column-labels" aria-hidden="true">
          <span>Spectre</span><span>Encounter</span><span>Spirit</span><span>Life</span>
          <span>Damage</span><span>Budget fits</span><span />
        </div>
        <ul className="monsters-list">
          {entries.slice(offset, offset + pageSize).map(entry => <SpectreRow key={entry.id}
            entry={entry} budget={budget} availability={filters.availability} />)}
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
        Forms that bind to the same summon share a row. Base Spirit comes from the summoned entry on PoE2DB.</p>
      <p>Community-reported locations link to their sources. Entries marked “Location unverified” have no confirmed encounter in this catalog.</p>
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

function SpectreRow({ entry, budget, availability }: {
  entry: Spectre; budget: number | undefined; availability: SpectreFilters["availability"];
}) {
  const [first, ...otherAreas] = visibleEncounters(entry, availability);
  const capacity = budget === undefined ? undefined : spiritCapacity(budget, entry.spirit);
  const speed = movementLabel(entry);
  return <li className="monsters-row">
    <details>
      <summary className="monsters-row-grid">
        <span className="monsters-name">
          <strong>{entry.name}{entry.variant ? <span className="monsters-variant"> · {entry.variant}</span> : null}</strong>
          <small>{entry.role} · {speed}</small>
        </span>
        <span className="monsters-encounter">
          <span>{first?.name ?? "Location unverified"}</span>
          {first ? <small>{encounterLabel(first)}</small> : null}
        </span>
        <span className="monsters-metric monsters-spirit">
          <span>Spirit</span><strong>{entry.spirit}</strong>
        </span>
        <span className="monsters-metric">
          <span>Base life</span><strong>{entry.life}%</strong>
        </span>
        <span className="monsters-metric">
          <span>Base damage</span><strong>{entry.damage}%</strong>
        </span>
        <span className="monsters-metric monsters-fit" data-fits={capacity !== undefined && capacity.copies > 0}>
          <span>Budget fits</span>
          <strong>{capacity ? `${number.format(capacity.copies)} ×` : "—"}</strong>
          {capacity ? <small>{number.format(capacity.forNext)} more for +1</small> : null}
        </span>
        <ChevronDown className="monsters-expand" size={17} aria-hidden="true" />
      </summary>
      <div className="monsters-detail">
        <div>
          <h3>Skills and movement</h3>
          {entry.skills ? <p>{entry.skills}</p> : null}
          <p>Base movement {entry.movementSpeed} · Base attack time {entry.attackTimeMs / 1000} s</p>
          {entry.movementTags.length ? <p className="monsters-movement-tags">
            {entry.movementTags.map(tag => <code key={tag}>{tag}</code>)}
          </p> : null}
        </div>
        <div>
          <h3>Spirit thresholds</h3>
          <dl className="monsters-thresholds">
            {[1, 2, 3].map(count => <div key={count}>
              <dt>{count} {count === 1 ? "copy" : "copies"}</dt>
              <dd>{count * entry.spirit} Spirit</dd>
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
          {first?.sourceUrl ? <p><a href={first.sourceUrl} target="_blank" rel="noopener noreferrer">Encounter report ↗</a></p> : null}
          <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer">Variant on PoE2DB ↗</a>
        </div>
      </div>
    </details>
  </li>;
}
