import { useEffect, useRef } from "react";
import type { TrapChoice } from "../tree/prosperosPact";

export function TrapChoiceDialog({ onChoose, onCancel }: {
  onChoose: (choice: TrapChoice) => void;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return <dialog ref={dialog} className="trap-choice" aria-labelledby="trap-choice-title"
    aria-describedby="trap-choice-description" onCancel={onCancel}>
    <h2 id="trap-choice-title">Which trap passive did this build use?</h2>
    <p id="trap-choice-description">In 1.0.1, Prospero’s Pact moved and Explosives Expert took its place.
      This build doesn’t identify the patch.</p>
    <button type="button" className="tool-button" onClick={() => onChoose("pact")}>
      <strong>Prospero’s Pact</strong>
      <span>1.0.0 · Add the moved passive as a goal for the next optimization.</span>
    </button>
    <button type="button" className="tool-button" onClick={() => onChoose("expert")}>
      <strong>Explosives Expert</strong>
      <span>1.0.1 or later · Keep the original position.</span>
    </button>
    <button type="button" className="popover-action" onClick={onCancel}>Cancel</button>
  </dialog>;
}
