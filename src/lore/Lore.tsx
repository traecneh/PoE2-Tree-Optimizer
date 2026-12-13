import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import timelineCoast from "../assets/lore-timeline-coast.jpg";
import { campaignLore, loreBuild, nextLoreSourceById, sourcesById, type LoreAct, type LoreSource, type LoreSourceId } from "./campaignLore";
import { historicalChronology, officialReading, undatedHistory, type LoreReference } from "./loreHistory";
import { useTimelineFocus } from "./useTimelineFocus";

type LoreView = { view: "acts" | "timeline"; act: LoreAct; anchor?: string };
const timelineMomentPrefix = "timeline-moment-";
const timelineSections = [
  { id: "timeline-history", label: "Earlier history" },
  ...campaignLore.map(chapter => ({ id: `timeline-act-${chapter.act}`, label: `Act ${chapter.act}` })),
  { id: "timeline-sources", label: "Official reading" },
];
const milestones = new Set<LoreSourceId>([
  "una-revives-hooded-one",
  "gateway-to-utzaal",
  "weapon-reforged",
  "choosing-ceremony",
  "edge-of-oblivion-ending",
]);

type SpoilerControlProps = { spoilersThrough: number; onSpoilersChange: (act: number) => void };

function SpoilerControl({ spoilersThrough, onSpoilersChange }: SpoilerControlProps) {
  return <div className="lore-spoiler-controls">
    <label htmlFor="lore-spoilers">Show spoilers through</label>
    <select id="lore-spoilers" value={spoilersThrough}
      onChange={event => onSpoilersChange(Number(event.currentTarget.value))}>
      <option value={0}>None</option>
      {campaignLore.map(chapter => <option key={chapter.act} value={chapter.act}>Act {chapter.act}</option>)}
    </select>
  </div>;
}

function readView(hash: string, previousAct: LoreAct = 5): LoreView {
  const target = hash.slice(1);
  if (target === "timeline") return { view: "timeline", act: previousAct };
  const isTimelineMoment = target.startsWith(timelineMomentPrefix) &&
    sourcesById.has(target.slice(timelineMomentPrefix.length));
  if (/^timeline-(history|sources|act-[1-6])$/.test(target) || isTimelineMoment) {
    return { view: "timeline", act: previousAct, anchor: target };
  }

  const source = target.startsWith("source-") ? sourcesById.get(target.slice(7)) : undefined;
  const chapter = campaignLore.find(entry => target === `act-${entry.act}`);
  return { view: "acts", act: source?.act ?? chapter?.act ?? previousAct, anchor: source ? target : undefined };
}

function ContinueReading({ sourceId, view }: { sourceId: string; view: LoreView["view"] }) {
  const nextId = nextLoreSourceById.get(sourceId);
  const next = nextId ? sourcesById.get(nextId) : undefined;
  if (!next) return null;

  const prefix = view === "timeline" ? timelineMomentPrefix : "source-";
  return <p className="lore-related">
    Continue with <a href={`#${prefix}${next.id}`}>{next.name} (Act {next.act})</a>
  </p>;
}

function LoreSourceCard({ source, showStory }: { source: LoreSource; showStory: boolean }) {
  const headingId = `lore-heading-${source.id}`;
  return <article className="atlas-overview-panel lore-source" id={`source-${source.id}`} tabIndex={-1}
    aria-labelledby={headingId} data-source-records={source.records.join(" ")}>
    <div className="lore-source-heading">
      <h3 id={headingId}>{source.name}</h3>
      <span>{source.kind}</span>
    </div>
    <p>{source.summary}</p>
    <div className="lore-location">
      <MapPin aria-hidden="true" size={17} />
      <div>
        <strong>{source.area}</strong>
        <p>{source.where}</p>
      </div>
    </div>
    {showStory && <p className="lore-story-details">{source.spoiler}</p>}
    <ContinueReading sourceId={source.id} view="acts" />
    <p className="lore-evidence">{source.evidence ?? "Placed in game files"}</p>
  </article>;
}

function ActsView({ act, spoilersThrough }: { act: LoreAct; spoilersThrough: number }) {
  const chapter = campaignLore.find(chapter => chapter.act === act)!;
  return <section className="lore-sources" aria-labelledby="lore-act-title">
    <nav className="lore-act-nav" aria-label="Campaign acts">
      {campaignLore.map(chapter => <a key={chapter.act} href={`#act-${chapter.act}`}
        aria-current={act === chapter.act ? "page" : undefined}>Act {chapter.act}</a>)}
    </nav>
    <div className="lore-view-heading">
      <h2 id="lore-act-title">{chapter.title}</h2>
      <p>{chapter.summary}</p>
    </div>
    <div className="lore-grid">
      {chapter.sources.map(source => <LoreSourceCard key={source.id} source={source} showStory={act <= spoilersThrough} />)}
    </div>
  </section>;
}

type TimelineSource = LoreSource & { act: LoreAct };

function ReferenceLink({ reference }: { reference: LoreReference }) {
  return <div>
    <a href={reference.href} target="_blank" rel="noopener noreferrer">{reference.name}</a>
    <span>{reference.description}</span>
  </div>;
}

function TimelineCard({ when, title, summary, spoiler, source, references, anchor, milestone, spoilersThrough }: LoreSource["moment"] & {
  summary: string;
  spoiler?: string;
  source?: TimelineSource;
  references?: readonly LoreReference[];
  anchor?: string;
  milestone?: boolean;
  spoilersThrough: number;
}) {
  return <li className="lore-timeline-event" data-milestone={milestone || undefined}>
    <p className="lore-when">{when}</p>
    <article className="atlas-overview-panel lore-timeline-card" id={anchor} tabIndex={anchor ? -1 : undefined}>
      <h4>{title}</h4>
      <p>{summary}</p>
      {spoiler && spoilersThrough >= (source?.act ?? 0) && <p className="lore-story-details">{spoiler}</p>}
      <div className="lore-timeline-sources">
        {source && <div>
          <a href={`#source-${source.id}`}>{source.name}</a>
          <span>Act {source.act} · {source.area}</span>
        </div>}
        {references?.map(reference => <ReferenceLink key={reference.href} reference={reference} />)}
      </div>
      {anchor && source && <ContinueReading sourceId={source.id} view="timeline" />}
    </article>
  </li>;
}

function Timeline({ spoilersThrough, onSpoilersChange }: SpoilerControlProps) {
  const { timelineRef, railRef, activeSection } = useTimelineFocus();

  return <section className="lore-timeline-view" aria-labelledby="lore-timeline-title" ref={timelineRef}>
    <div className="lore-timeline-hero">
      <img src={timelineCoast} alt="" width={2060} height={763} decoding="async" fetchPriority="high" />
      <div className="lore-timeline-hero-copy">
        <h2 id="lore-timeline-title">Campaign Timeline</h2>
        <p>Follow Wraeclast’s earlier history into Acts 1–6, with dates, quest stages, and links to where you learn each story.</p>
      </div>
    </div>
    <nav className="lore-timeline-nav" aria-label="Jump to timeline section" ref={railRef}>
      <div className="lore-timeline-links">
        {timelineSections.map(section => <a key={section.id} href={`#${section.id}`}
          aria-current={section.id === activeSection ? "location" : undefined}>{section.label}</a>)}
      </div>
      <div className="lore-timeline-select">
        <label htmlFor="lore-timeline-jump">Jump to</label>
        <select id="lore-timeline-jump" value={activeSection}
          onChange={event => { window.location.hash = event.currentTarget.value; }}>
          {timelineSections.map(section => <option key={section.id} value={section.id}>{section.label}</option>)}
        </select>
      </div>
      <SpoilerControl spoilersThrough={spoilersThrough} onSpoilersChange={onSpoilersChange} />
    </nav>
    <section className="lore-timeline-section" aria-labelledby="timeline-history" data-timeline-section="timeline-history">
      <div className="lore-chapter-heading">
        <h3 id="timeline-history" tabIndex={-1}>Earlier history</h3>
        <p>Dated records identify what carries the date. Undated accounts describe eras or relative order. Estimates link to their evidence.</p>
      </div>
      {[
        { title: "Undated accounts", events: undatedHistory },
        { title: "Dates and milestones", events: historicalChronology },
      ].map(group => <div className="lore-history-group" key={group.title}>
        <h4>{group.title}</h4>
        <ol className="lore-timeline">
          {group.events.map(({ source, ...event }) => <TimelineCard key={event.title} {...event}
            source={source ? sourcesById.get(source) : undefined} spoilersThrough={spoilersThrough} />)}
        </ol>
      </div>)}
    </section>
    {campaignLore.map(chapter => {
      const headingId = `timeline-act-${chapter.act}`;
      return <section key={chapter.act} className="lore-timeline-section" aria-labelledby={headingId}
        data-timeline-section={headingId} data-act={chapter.act}>
        <div className="lore-chapter-heading">
          <h3 id={headingId} tabIndex={-1}><span>Act {chapter.act}</span> {chapter.title}</h3>
          <p>{chapter.summary}</p>
        </div>
        {"timelineNote" in chapter && <p className="lore-timeline-note">{chapter.timelineNote}</p>}
        <ol className="lore-timeline">
          {chapter.sources.map(source => <TimelineCard key={source.id} {...source.moment}
            summary={source.summary} spoiler={source.spoiler} source={{ ...source, act: chapter.act }}
            anchor={`${timelineMomentPrefix}${source.id}`} milestone={milestones.has(source.id)} spoilersThrough={spoilersThrough} />)}
        </ol>
      </section>;
    })}
    <section className="lore-timeline-section lore-reading" aria-labelledby="timeline-sources" data-timeline-section="timeline-sources">
      <h3 id="timeline-sources" tabIndex={-1}>Official reading</h3>
      <div className="atlas-overview-panel lore-reading-list lore-timeline-sources">
        {officialReading.map(reference => <ReferenceLink key={reference.href} reference={reference} />)}
      </div>
    </section>
  </section>;
}

export function Lore() {
  const [route, setRoute] = useState(() => readView(window.location.hash));
  const [spoilersThrough, setSpoilersThrough] = useState(0);
  const { view, act, anchor } = route;

  useEffect(() => {
    const updateRoute = () => setRoute(previous => readView(window.location.hash, previous.act));
    window.addEventListener("hashchange", updateRoute);
    return () => window.removeEventListener("hashchange", updateRoute);
  }, []);

  useEffect(() => {
    if (!anchor) return;
    const target = document.getElementById(anchor);
    target?.focus({ preventScroll: true });
    const block = anchor.startsWith(timelineMomentPrefix) ? "center" : view === "timeline" ? "start" : "nearest";
    target?.scrollIntoView?.({ block });
  }, [anchor, view]);

  return <main className="atlas-overview lore-page">
    <section className={`atlas-overview-panel lore-intro${view === "timeline" ? " lore-intro-timeline" : ""}`}
      aria-labelledby="lore-title">
      <div className="lore-intro-top">
        <h1 id="lore-title">Lore</h1>
        {view === "acts" && <SpoilerControl spoilersThrough={spoilersThrough} onSpoilersChange={setSpoilersThrough} />}
      </div>
      <nav className="lore-view-nav" aria-label="Lore views">
        <a href={`#act-${act}`} aria-current={view === "acts" ? "page" : undefined}>Acts 1–6</a>
        <a href="#timeline" aria-current={view === "timeline" ? "page" : undefined}>Timeline</a>
      </nav>
    </section>

    {view === "acts" ? <ActsView act={act} spoilersThrough={spoilersThrough} />
      : <Timeline spoilersThrough={spoilersThrough} onSpoilersChange={setSpoilersThrough} />}

    <p className="lore-provenance">PoE2 campaign records checked against Steam build {loreBuild} (1.0.0).</p>
  </main>;
}
