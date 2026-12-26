import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Plus, Users, X } from "lucide-react";
import { catalog, filterSpectres, isSpectreVisible, parseSpirit, type Spectre, type SpectreVisibility } from "./spectreCatalog";
import { compareLineups, lineupSpirit, scoreLineup, type LineupMember, type LineupResult, type OverallLineup } from "./spectreLineups";
import type { LineupSearchRequest, LineupSearchResult } from "./spectreLineupSearch.worker";
import { spectreSpiritCost } from "./spectreSpirit";
import type { MovementMode } from "./spectreEvidence";
import { viabilityLevel } from "./spectreViability";

type DraftMember = { spectre: Spectre; count: string };
type Comparison = { budget: number; reservationEfficiency: number; pool: string; result: ReturnType<typeof compareLineups> };
type LineupOutput = ReturnType<typeof scoreLineup>;

const number = new Intl.NumberFormat("en");
const outputNumber = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });
const percentage = new Intl.NumberFormat("en", { maximumFractionDigits: 1, signDisplay: "exceptZero" });
const sharePercent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
const modes = [{ key: "clear", label: "Clear" }, { key: "boss", label: "Bossing" }] as const;

const reference = catalog.entries.find(entry => entry.name === "Chaos Zealot" && entry.variant === "Spark");
const starterIds = [
  "metadata/monsters/vaalmonsters/zealots/vaalzealotspearfirebloodied",
  "metadata/monsters/wraith/wraithspookylightningspectre",
];

function starterLineup(budget: number | undefined, reservationEfficiency: number, visibility: SpectreVisibility): DraftMember[] {
  const starter = starterIds.flatMap(id => {
    const spectre = catalog.entries.find(entry => entry.id === id);
    return spectre && isSpectreVisible(spectre, visibility) ? [{ spectre, count: "0" }] : [];
  });
  if (reference && isSpectreVisible(reference, visibility)) {
    const cost = spectreSpiritCost(reference.spirit, reservationEfficiency);
    starter.unshift({ spectre: reference, count: String(Math.floor((budget ?? 0) / cost)) });
  }
  return starter;
}

function spectreLabel(spectre: Spectre) {
  return [spectre.name, spectre.variant, spectre.captureUnverified && "Capture unverified"].filter(Boolean).join(" · ");
}

function versusSpark(value: number, baseline: number) {
  return baseline > 0 ? `${percentage.format(100 * (value / baseline - 1))}% vs. Spark` : undefined;
}

export function SpectreLineup({ budget, reservationEfficiency, allEntries, filteredEntries, searchKey, visibility, movementMode }: {
  budget: number | undefined; reservationEfficiency: number;
  allEntries: Spectre[]; filteredEntries: Spectre[]; searchKey: string; movementMode: MovementMode;
  visibility: SpectreVisibility;
}) {
  const { hideUnverified, hideUnverifiedCaptures, hideSlower } = visibility;
  const [selected, setSelected] = useState(() => starterLineup(budget, reservationEfficiency, visibility));
  // Pause hidden captures without losing their counts when switching the filter back off.
  const draft = useMemo(() => hideUnverifiedCaptures
    ? selected.filter(({ spectre }) => !spectre.captureUnverified) : selected, [selected, hideUnverifiedCaptures]);
  const [query, setQuery] = useState("");
  const [comparison, setComparison] = useState<Comparison>();
  const searchBox = useRef<HTMLInputElement>(null);
  const costOf = (spectre: Spectre) => spectreSpiritCost(spectre.spirit, reservationEfficiency);
  const currentEntries = useMemo(() => new Map(allEntries.map(e => [e.id, e])), [allEntries]);
  const spark = reference && currentEntries.get(reference.id);
  const pool = JSON.stringify([movementMode, allEntries[0]?.options]) + "|" + draft.map(({ spectre }) => spectre.id).join("|");
  const matches = useMemo(() => query.trim() ? filterSpectres(allEntries, {
    query, sort: "name", availability: "all", role: "", movement: "", skillType: "", affordable: false, budget,
    hideUnverified, hideUnverifiedCaptures, hideSlower,
  }).filter(spectre => !draft.some(member => member.spectre.id === spectre.id)).slice(0, 6) : [],
  [query, draft, budget, hideUnverified, hideUnverifiedCaptures, hideSlower, allEntries]);
  const members = useMemo(() => draft.map(({ spectre, count }) => ({
    spectre: currentEntries.get(spectre.id) ?? spectre, copies: parseSpirit(count) ?? 0,
  })), [draft, currentEntries]);
  const spent = lineupSpirit(members, reservationEfficiency);
  const invalidCounts = draft.some(({ count }) => parseSpirit(count) === undefined);
  const fits = budget !== undefined && Number.isSafeInteger(spent) && spent <= budget;
  const valid = fits && !invalidCounts && spent > 0;
  const current = useMemo(() => valid ? scoreLineup(members) : undefined, [members, valid]);
  const sparkCopies = spark && budget !== undefined ? Math.floor(budget / costOf(spark)) : 0;
  const baseline = useMemo(() => spark && sparkCopies ? scoreLineup([{ spectre: spark, copies: sparkCopies }]) : undefined,
    [sparkCopies, spark]);
  const results = comparison?.budget === budget && comparison?.reservationEfficiency === reservationEfficiency
    && comparison?.pool === pool ? comparison.result : undefined;

  function add(spectre: Spectre) {
    setSelected(previous => {
      if (previous.some(member => member.spectre.id === spectre.id)) return previous;
      return [...previous, { spectre, count: budget !== undefined && spent + costOf(spectre) <= budget ? "1" : "0" }];
    });
    setQuery("");
    searchBox.current?.focus();
  }

  function applySuggestion(members: LineupMember[]) {
    const counts = new Map(members.map(({ spectre, copies }) => [spectre.id, copies]));
    setSelected(previous => previous.map(member => hideUnverifiedCaptures && member.spectre.captureUnverified
      ? member : { ...member, count: String(counts.get(member.spectre.id) ?? 0) }));
  }

  return <details className="atlas-overview-panel monsters-controls monsters-lineup">
    <summary>
      <Users size={17} aria-hidden="true" />
      <span>Lineup builder</span>
      <small>Find and compare mixes</small>
      <ChevronDown size={17} aria-hidden="true" />
    </summary>
    <div className="monsters-lineup-heading">
      <p role="status" className="monsters-lineup-spend" data-over={budget !== undefined && !fits}>
        {number.format(spent)}{budget !== undefined && ` / ${number.format(budget)}`} Spirit
        {budget !== undefined && (fits ? ` · ${number.format(budget - spent)} free` : ` · ${number.format(spent - budget)} over`)}
      </p>
    </div>
    <div className="monsters-lineup-workspace">
      <div className="monsters-lineup-editor">
        <label htmlFor="lineup-search">Add a Spectre</label>
        <input id="lineup-search" type="search" ref={searchBox} placeholder="Search by name or variant" value={query}
          onChange={event => setQuery(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.key === "Enter" && matches[0]) {
              event.preventDefault();
              add(matches[0]);
            }
            if (event.key === "Escape") setQuery("");
          }} />
        {query.trim() && (matches.length ? <ul className="monsters-lineup-matches" aria-label="Matching Spectres">
          {matches.map(spectre => <li key={spectre.id}>
            <button type="button" onClick={() => add(spectre)} aria-label={`Add ${spectreLabel(spectre)}`}>
              <Plus size={15} aria-hidden="true" /><span>{spectreLabel(spectre)}</span><small>{costOf(spectre)} Spirit</small>
            </button>
          </li>)}
        </ul> : <p className="monsters-lineup-note" role="status">No unselected Spectres match.</p>)}

        {draft.length < selected.length && <p className="monsters-lineup-note" role="status">
          Unverified captures are paused. Uncheck “Hide unverified captures” to restore them.
        </p>}
        {draft.length > 0 && <ul className="monsters-lineup-roster" aria-label="Selected Spectres">
          {draft.map(({ spectre, count }) => <li key={spectre.id}>
            <span className="monsters-lineup-name">
              <strong>{spectre.name}</strong>
              {spectre.captureUnverified && <small>Capture unverified</small>}
              <small>{spectre.variant && `${spectre.variant} · `}{costOf(spectre)} Spirit each</small>
            </span>
            <label>
              <span aria-hidden="true">Copies</span>
              <input type="number" min={0} step={1} inputMode="numeric" value={count}
                aria-label={`Copies of ${spectreLabel(spectre)}`} aria-invalid={parseSpirit(count) === undefined}
                onChange={event => {
                  const value = event.currentTarget.value;
                  setSelected(previous => previous.map(member => member.spectre.id === spectre.id ? { ...member, count: value } : member));
                }} />
            </label>
            <button type="button" className="monsters-lineup-remove" aria-label={`Remove ${spectreLabel(spectre)}`}
              onClick={() => setSelected(previous => previous.filter(member => member.spectre.id !== spectre.id))}>
              <X size={16} aria-hidden="true" />
            </button>
          </li>)}
        </ul>}
      </div>
      <div className="monsters-lineup-comparison">
        <h3>Your lineup</h3>
        {current ? <dl className="monsters-lineup-metrics">
          {modes.map(({ key, label }) => <div key={key}>
            <dt>{label}</dt>
            <dd><strong>{outputNumber.format(current[key].output)}</strong>
              <small>{versusSpark(current[key].output, baseline?.[key].output ?? 0)}</small></dd>
          </div>)}
        </dl> : <p className="monsters-lineup-note" role="status">
          {budget === undefined ? "Enter your Free Spirit budget above."
            : invalidCounts ? "Enter whole copy counts starting at zero."
              : !fits ? "Reduce copies or raise Free Spirit to score this lineup."
                : "Add at least one copy to score your lineup."}
        </p>}
        <p className="monsters-lineup-note">Modeled output at level {viabilityLevel}.
          {movementMode !== "base" && (movementMode === "run" ? " Fastest" : " Slowest") + " available speed."}
          {baseline ? ` Compared with ${sparkCopies} × Chaos Zealot Spark at this budget.` : ""}</p>
        <AutomaticMixSearch key={searchKey} candidates={filteredEntries} budget={budget}
          reservationEfficiency={reservationEfficiency} baseline={baseline} onApply={members => {
            setSelected(members.map(({ spectre, copies }) => ({ spectre, count: String(copies) })));
          }} />
        <button type="button" className="monsters-lineup-compare"
          disabled={budget === undefined || !draft.some(({ spectre }) => costOf(spectre) <= budget)}
          onClick={() => {
            if (budget !== undefined) {
              setComparison({
                budget, reservationEfficiency, pool,
                result: compareLineups(members.map(member => member.spectre), budget, reservationEfficiency),
              });
            }
          }}>Compare mixes</button>
        {results ? <>
          <p className="monsters-lineup-note" role="status">
            {results.complete ? `${number.format(results.checked)} lineups compared.`
              : `Search limit reached after ${number.format(results.checked)} lineups. Showing the best found.`}
          </p>
          <div className="monsters-lineup-suggestions">
            {modes.map(({ key, label }) => {
              const best = results.mixed[key] ?? results.best[key];
              return best && <LineupSuggestion key={key} lineup={best} mode={key}
                title={`Best ${label}${results.mixed[key] ? " mix" : " lineup"}`}
                baseline={baseline} apply={() => applySuggestion(best.members)} />;
            })}
          </div>
        </> : <p className="monsters-lineup-note">Compare tries different copy counts for every selected variant, including those set to zero.</p>}
      </div>
    </div>
  </details>;
}

type SearchState = { status: "running" | "failed" } | { status: "complete"; result: LineupSearchResult };

function AutomaticMixSearch({ candidates, budget, reservationEfficiency, baseline, onApply }: {
  candidates: Spectre[]; budget: number | undefined; reservationEfficiency: number;
  baseline: LineupOutput | undefined; onApply: (members: LineupMember[]) => void;
}) {
  const [search, setSearch] = useState<SearchState>();
  const worker = useRef<Worker | undefined>(undefined);
  useEffect(() => () => {
    worker.current?.terminate();
    worker.current = undefined;
  }, []);
  const affordable = budget === undefined ? [] : candidates.filter(({ viability }) => viability.spiritCost <= budget);
  const running = search?.status === "running";
  const result = search?.status === "complete" ? search.result : undefined;
  const overall = result?.overall;

  function runSearch() {
    if (worker.current) {
      worker.current.terminate();
      worker.current = undefined;
      setSearch(undefined);
      return;
    }
    if (budget === undefined) return;
    try {
      const task = new Worker(new URL("./spectreLineupSearch.worker.ts", import.meta.url), { type: "module" });
      worker.current = task;
      function finish(state: SearchState) {
        if (worker.current !== task) return;
        task.terminate();
        worker.current = undefined;
        setSearch(state);
      }
      task.onmessage = ({ data }: MessageEvent<LineupSearchResult>) => finish({ status: "complete", result: data });
      const fail = () => finish({ status: "failed" });
      task.onerror = fail;
      task.onmessageerror = fail;
      task.postMessage({ candidates: affordable, budget, reservationEfficiency } satisfies LineupSearchRequest);
      setSearch({ status: "running" });
    } catch {
      worker.current?.terminate();
      worker.current = undefined;
      setSearch({ status: "failed" });
    }
  }

  return <section className="monsters-lineup-auto" aria-label="Automatic mix search">
    <button type="button" className="monsters-lineup-find" onClick={runSearch} disabled={!affordable.length}>
      {running ? "Cancel search" : "Find best mixes"}
    </button>
    <p className="monsters-lineup-note" role="status">
      {running ? `Comparing lineups from ${number.format(affordable.length)} filtered variants…`
        : search?.status === "failed" ? "The search could not finish. Try again."
          : result ? `${number.format(result.checked)} lineups checked. ${result.pairLimited
              ? "Search limit reached. Showing the best found."
              : result.eligible > 2 ? "Larger mixes use a shortlist." : ""}`
            : budget === undefined ? "Enter your Free Spirit budget to search."
              : affordable.length ? "Uses the current catalog filters."
                : "No Spectres match your filters and Spirit budget."}
    </p>
    {result && <div className="monsters-lineup-suggestions">
      {modes.map(({ key, label }) => {
        const lineup = result.mixed[key] ?? result.solo[key];
        return lineup && <LineupSuggestion key={key} lineup={lineup} mode={key}
          title={`Best ${label} ${result.mixed[key] ? "mix" : "lineup"} found`}
          baseline={baseline} apply={() => onApply(lineup.members)} />;
      })}
      {overall && <LineupSuggestion lineup={overall.lineup} balance={overall}
        title={`Best Overall ${result.mixed.clear ? "mix" : "lineup"} found`}
        apply={() => onApply(overall.lineup.members)} />}
    </div>}
  </section>;
}

function LineupSuggestion({ lineup, title, apply, ...display }: {
  lineup: LineupResult; title: string; apply: () => void;
} & ({ mode: "clear" | "boss"; baseline: LineupOutput | undefined } | { balance: OverallLineup })) {
  return <div className={`monsters-lineup-suggestion${"balance" in display ? " monsters-lineup-overall" : ""}`}>
    <h4>{title}</h4>
    {"balance" in display ? <>
      <p>Clear <strong>{outputNumber.format(lineup.output.clear.output)}</strong>
        {" · "}Bossing <strong>{outputNumber.format(lineup.output.boss.output)}</strong></p>
      <small>
        {display.balance.clearShare === undefined ? "No Clear output" : `${sharePercent.format(display.balance.clearShare)} of best Clear`}
        {" · "}
        {display.balance.bossShare === undefined ? "No Bossing output" : `${sharePercent.format(display.balance.bossShare)} of best Bossing`}
      </small>
    </> : <SpecializedOutput lineup={lineup} {...display} />}
    <ul>{lineup.members.map(({ spectre, copies }) => <li key={spectre.id}>{copies} × {spectreLabel(spectre)}</li>)}</ul>
    <small>{number.format(lineup.spirit)} Spirit</small>
    <button type="button" onClick={apply} aria-label={`Use ${title.toLowerCase()}`}>Use lineup</button>
  </div>;
}

function SpecializedOutput({ lineup, mode, baseline }: { lineup: LineupResult; mode: "clear" | "boss"; baseline: LineupOutput | undefined }) {
  const value = lineup.output[mode].output;
  const other = mode === "clear" ? modes[1] : modes[0];
  const otherValue = lineup.output[other.key].output;
  const otherDelta = versusSpark(otherValue, baseline?.[other.key].output ?? 0);
  return <>
    <p><strong>{outputNumber.format(value)}</strong> {versusSpark(value, baseline?.[mode].output ?? 0)}</p>
    <small>{other.label} {outputNumber.format(otherValue)}{otherDelta && ` · ${otherDelta}`}</small>
  </>;
}
