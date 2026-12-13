import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check } from "lucide-react";
import dialArtwork from "../assets/ring-of-statues-dial.jpg";
import { allStatuesUp, solveStatuePuzzle, statuePositions } from "./statuePuzzle";

const clockPoints = statuePositions.map((_, index) => {
  const angle = index * 2 * Math.PI / statuePositions.length;
  return { left: `${50 + 50 * Math.sin(angle)}%`, top: `${50 - 50 * Math.cos(angle)}%` };
});

export function PuzzleSolver() {
  const [raised, setRaised] = useState(0);
  const [showSolution, setShowSolution] = useState(false);
  const solutionPanel = useRef<HTMLElement>(null);
  const steps = showSolution ? solveStatuePuzzle(raised) : undefined;
  const raisedCount = statuePositions.filter((_, index) => raised & (1 << index)).length;

  useEffect(() => {
    if (showSolution) solutionPanel.current?.scrollIntoView({ block: "nearest" });
  }, [showSolution]);

  function updateStatues(state: number | ((previous: number) => number)) {
    setRaised(state);
    setShowSolution(false);
  }

  return <main className="atlas-overview puzzle-page">
    <section className="atlas-overview-panel puzzle-intro" aria-labelledby="puzzle-title">
      <p className="puzzle-location">Act 5 · Eternal Pantheon</p>
      <h1 id="puzzle-title">Ring of Statues</h1>
      <p>Raise all eight statues’ arms to open the Oriath Sarcophagus in the center.</p>
    </section>

    <div className="puzzle-workspace">
      <form className="atlas-overview-panel puzzle-input" aria-labelledby="puzzle-layout-title"
        onSubmit={event => { event.preventDefault(); setShowSolution(true); }}>
        <h2 id="puzzle-layout-title">Match your statues</h2>
        <p>Use 12 for the top statue. Tap each position to match its arms in-game.</p>
        <div className="puzzle-clock" role="group" aria-label="Statue positions clockwise from 12"
          data-complete={raised === allStatuesUp}>
          <img className="puzzle-dial-art" src={dialArtwork} alt="" width={800} height={800} />
          <output className="puzzle-count" aria-label="Statues with arms up">
            {raised === allStatuesUp && <Check size={14} aria-hidden="true" />}
            <strong>{raisedCount} / {statuePositions.length}</strong> up
          </output>
          <div className="puzzle-clock-face">
            {statuePositions.map((position, index) => {
              const isUp = Boolean(raised & (1 << index));
              const Direction = isUp ? ArrowUp : ArrowDown;
              const stepNumber = (steps?.indexOf(index) ?? -1) + 1;
              return <button key={position} type="button" className="puzzle-statue" style={clockPoints[index]}
                aria-label={`${position} arms up`} aria-pressed={isUp} data-step={stepNumber || undefined}
                onClick={() => updateStatues(previous => previous ^ (1 << index))}>
                <strong>{position}</strong>
                <span className="puzzle-statue-state"><Direction size={13} aria-hidden="true" />{isUp ? "Up" : "Down"}</span>
                {stepNumber > 0 && <span className="puzzle-step-number" aria-hidden="true">{stepNumber}</span>}
              </button>;
            })}
          </div>
        </div>
        <div className="puzzle-actions">
          <div className="puzzle-presets" aria-label="Set all statue positions" role="group">
            <button type="button" onClick={() => updateStatues(0)}>All down</button>
            <button type="button" onClick={() => updateStatues(allStatuesUp)}>All up</button>
          </div>
          <button type="submit" className="puzzle-solve">Solve puzzle</button>
        </div>
      </form>

      <section ref={solutionPanel} className="atlas-overview-panel puzzle-solution" aria-labelledby="puzzle-steps-title">
        <h2 id="puzzle-steps-title">Click order</h2>
        <div aria-live="polite" aria-atomic="true">
          {steps?.length ? <>
            <p>Click each numbered statue once in-game.</p>
            <ol className="puzzle-steps">
              {steps.map((index, order) => <li key={index}>
                <span className="puzzle-step-number" aria-hidden="true">{order + 1}</span>
                <strong>{statuePositions[index]}</strong>
              </li>)}
            </ol>
          </> : steps ? <p className="puzzle-ready">All arms are up. The sarcophagus can open.</p>
            : showSolution ? <p>Check that all eight positions match the game.</p>
            : <p>Set your statue positions, then select <strong>Solve puzzle</strong>.</p>}
        </div>
        <p className="puzzle-rule">In-game clicks flip that statue and the two directly beside it.</p>
      </section>
    </div>
  </main>;
}
