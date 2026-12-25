import { Gem, LocateFixed, X } from "lucide-react";
import type { useSplitPlanner } from "../app/useSplitPlanner";
import { splitPersonalityStarts } from "../tree/splitPersonality";
import type { SplitRoute } from "../tree/splitPersonalityOptimizer";
import { ControlTooltip } from "./ControlTooltip";

type Props = {
  planner: ReturnType<typeof useSplitPlanner>;
  onLocate: (id: string) => void;
  onApply: (route: SplitRoute) => void;
};

export function SplitPlanner({ planner, onLocate, onApply }: Props) {
  const { run, compare, cancel, route, paid } = planner;
  const result = run?.comparison;
  const best = result?.route;
  const saved = result?.baseline !== undefined && best ? result.baseline - best.points : undefined;
  return <div className="split-planner">
    {!run ? <ControlTooltip id="split-find-tip" block
      text="Compare the fewest main points for your goals with and without a jewel. Includes the socket path. Keeps allocated passives by default and ignores Build Focus weights.">
      <button type="button" className="tool-button split-find" aria-describedby="split-find-tip" onClick={() => compare()}>
        <Gem size={14} aria-hidden="true" />Find best Split Personality
      </button>
    </ControlTooltip> : <section className="split-comparison" aria-label="Split Personality comparison">
      <div className="split-heading">
        <strong>Split Personality</strong>
        <button type="button" className="tool-button" onClick={cancel}
          aria-label={run.running ? "Cancel jewel search" : "Dismiss jewel preview"}><X size={14} aria-hidden="true" /></button>
      </div>
      <div role="status">
        {run.running && "Comparing sockets and starts…"}
        {run.error}
        {result && <>
          <div className="split-totals">
            <span>Without <b>{result.baseline ?? "—"}</b></span>
            <span>With <b>{best?.points ?? "—"}</b></span>
            {saved !== undefined && (saved > 0 ? <strong>Save {saved} {saved === 1 ? "pt" : "pts"}</strong>
              : <b>No savings found</b>)}
          </div>
          {best && (saved === undefined || saved > 0) ? <>
            <button type="button" className="tool-button split-locate" onClick={() => onLocate(best.jewel.socketId)}
              title="Center this socket on the tree">
              <LocateFixed size={14} aria-hidden="true" />
              {splitPersonalityStarts[best.jewel.classId]} · Socket #{best.jewel.socketId}
            </button>
            {best.points > result.limit && <p>Over the {result.limit}-point limit by {best.points - result.limit}.</p>}
            {planner.unchanged && <p>Your current jewel and allocation already match.</p>}
          </> : <p>{best ? "Keep the no-jewel route for these goals." : "No eligible socket and start found."}</p>}
          <small>{result.exact ? "Exact" : "Estimate"} · {result.socketCount} sockets × {result.rollCount} starts · Socket path included</small>
          {!!paid && !run.replan && <small>Both totals keep your {paid} allocated {paid === 1 ? "point" : "points"}.</small>}
        </>}
      </div>
      {paid > 0 && <label className="split-replan">
        <input type="checkbox" checked={run.replan} disabled={run.running} onChange={e => compare(e.currentTarget.checked)} />
        Replan from class starts
      </label>}
      {run.replan && <small>Applying replaces main passives. Only goals and required weapon attachments are kept.</small>}
      {route && <button type="button" className="tool-button split-apply" onClick={() => onApply(route)}>
        {run.replan ? "Replace main tree" : "Apply route and jewel"}
      </button>}
    </section>}
  </div>;
}
