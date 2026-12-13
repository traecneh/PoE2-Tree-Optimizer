import discordLogo from "../assets/discord.svg";
import poe2Logo from "../assets/path-of-exile-2-logo.png";
import grindingGearLogo from "../assets/grinding-gear-games.png";
import forumIcon from "../assets/path-of-exile-forum.png";
import steamLogo from "../assets/steam.svg";
import { atlasTreeSnapshots, loreHref, monstersHref, optimizerHref, puzzlesHref, resources, treeSummary } from "./atlasContent";

const numberFormat = new Intl.NumberFormat("en");
const calendarDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const extractionDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/New_York" });
const resourceIcons = {
  website: poe2Logo,
  steam: steamLogo,
  patches: forumIcon,
  developer: grindingGearLogo,
  discord: discordLogo,
};
const newTabLink = {
  target: "_blank",
  rel: "noopener noreferrer",
  title: "Opens in a new tab",
  "aria-description": "Opens in a new tab.",
};

const coverage = [
  ["Tree nodes", treeSummary.nodes],
  ["Connections", treeSummary.connections],
  ["Notables", treeSummary.notables],
  ["Keystones", treeSummary.keystones],
  ["Jewel sockets", treeSummary.jewelSockets],
  ["Ascendancies", treeSummary.ascendancies],
  ["Start positions", treeSummary.startPositions],
  ["Node groups", treeSummary.groups],
] as const;

export function Overview() {
  return <main className="atlas-overview">
    <section className="atlas-overview-panel atlas-intro" aria-labelledby="overview-title">
      <div className="atlas-intro-copy">
        <h1 id="overview-title">Path of Exile 2 Game Atlas</h1>
        <p>Game Atlas is a Path of Exile 2 passive tree reference and build planner. Use the <a href={optimizerHref}>Skill Tree Optimizer</a> to explore passives and ascendancies, plan from a class start, and compare routes through the nodes your build needs. Browse <a href={monstersHref}>Spectres</a> to compare encounters and Spirit costs. Open the <a href={puzzlesHref}>Puzzle Solver</a> for the Eternal Pantheon’s Ring of Statues, or follow the Acts 1–6 campaign timeline in <a href={loreHref}>Lore</a>. Resources cover game announcements, patch notes, platform details, and community discussion.</p>
      </div>

      <section className="atlas-resource-panel" id="official-resources" aria-labelledby="resources-title">
        <h2 id="resources-title">Resources</h2>
        <div className="atlas-resources">
          {resources.map(resource => <a key={resource.id} href={resource.href} className="atlas-resource" {...newTabLink}>
            <span className={`atlas-resource-icon${resource.id === "developer" ? " atlas-resource-icon--light" : ""}`}>
              <img src={resourceIcons[resource.id]} alt="" width={44} height={26} />
            </span>
            <div><strong>{resource.title}</strong><p>{resource.description}</p></div>
            <span className="atlas-resource-arrow" aria-hidden="true">↗</span>
          </a>)}
        </div>
      </section>
    </section>

    <section className="atlas-overview-panel atlas-versions" id="versions" aria-labelledby="versions-title">
      <div className="atlas-section-heading">
        <h2 id="versions-title">Version Tracking</h2>
        <span className="atlas-snapshot-count">{atlasTreeSnapshots.length} snapshots</span>
      </div>
      <p>Game updated is the Steam build date. Tree data extracted is when the Atlas data was pulled from the game files.</p>
      <div className="atlas-version-table-scroll" role="region" aria-label="Tree snapshots" tabIndex={0}>
        <table className="atlas-version-table" aria-labelledby="versions-title">
          <thead>
            <tr>
              <th scope="col">Version</th>
              <th scope="col">Steam Build</th>
              <th scope="col">Game Updated</th>
              <th scope="col">Tree Data Extracted</th>
              <th scope="col">What Changed?</th>
            </tr>
          </thead>
          <tbody>
            {atlasTreeSnapshots.map(snapshot => {
              const gameDate = snapshot.gameUpdated ?
                <time dateTime={snapshot.gameUpdated}>{calendarDate.format(new Date(snapshot.gameUpdated))}</time> : null;
              return <tr key={snapshot.version}>
                <th scope="row">
                  <span className="atlas-version-label">
                    {snapshot.version}
                    {snapshot.version === treeSummary.gameVersion ? <span className="atlas-bundled-badge">Bundled</span> : null}
                  </span>
                </th>
                <td>{snapshot.steamBuild ? <a href={`https://steamdb.info/patchnotes/${snapshot.steamBuild}/`} {...newTabLink}>Steam build {snapshot.steamBuild}</a> : "—"}</td>
                <td>{snapshot.patchNotes ? <a href={snapshot.patchNotes} {...newTabLink}>{gameDate}</a> : gameDate ?? "—"}</td>
                <td><time dateTime={snapshot.extractedAt}>{extractionDate.format(new Date(snapshot.extractedAt))}</time></td>
                <td>{snapshot.changes ?? "Snapshot indexed"}</td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </section>

    <section className="atlas-overview-panel atlas-coverage-panel" id="atlas-coverage" aria-labelledby="coverage-title">
      <h2 id="coverage-title">Atlas Coverage</h2>
      <dl className="atlas-coverage">
        {coverage.map(([label, count]) => <div key={label}>
          <dt>{label}</dt>
          <dd>{numberFormat.format(count)}</dd>
        </div>)}
      </dl>
    </section>

    <footer className="atlas-overview-footer">
      <nav aria-label="Game Atlas policies and support">
        <a href="https://gameatlas.games/privacy/">Privacy</a>
        <a href="https://gameatlas.games/terms/">Terms</a>
        <a href="https://gameatlas.games/support/">Support Game Atlas</a>
      </nav>
      <span>© {new Date().getUTCFullYear()} Game Atlas</span>
    </footer>
  </main>;
}
