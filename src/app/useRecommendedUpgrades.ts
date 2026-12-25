import { useEffect, useMemo, useRef, useState } from "react";
import type { AllocatedTreeScoreInputs } from "../tree/allocatedTreeScore";
import { rankUpgrades, remainingPoints, upgradesWithinBudget, type Upgrade, type UpgradeRequest, type UpgradeResult } from "../tree/recommendedUpgrades";
import { edgeKeysFromNodePath } from "./allocationPlan";

type Result = { request: UpgradeRequest; value: UpgradeResult };

export function useRecommendedUpgrades(input: AllocatedTreeScoreInputs, mainLimit: number, paused?: string) {
  const [open, setOpen] = useState(false);
  const [heat, setHeat] = useState(false);
  const [budget, setBudget] = useState(5);
  const [result, setResult] = useState<Result>();
  const [selection, setSelection] = useState<Upgrade>();
  const selectedButton = useRef<HTMLButtonElement>(null);
  const remaining = remainingPoints({ input, mainLimit });
  const limit = Math.min(budget, remaining);
  const message = paused ?? (!input.rootNodeId ? "Choose a path start to see upgrades."
    : !remaining ? "No main passive points remaining."
    : input.settings.mode !== "weighted" ? "Select Build Focus above and choose an effect to rank nearby passives."
    : !input.settings.preferences.length ? "Choose a skill preset or an effect in Build Focus above." : undefined);
  const request = useMemo(() => open && !message ? { input, mainLimit } : undefined, [open, message, input, mainLimit]);

  useEffect(() => {
    setSelection(undefined);
    if (!request) {
      setResult(undefined);
      return;
    }
    let active = true;
    let worker: Worker | undefined;
    function finish(value: UpgradeResult) {
      if (active && request) setResult({ request, value });
      worker?.terminate();
    }
    const error = () => finish({ upgrades: [], error: "Could not rank upgrades. Close and reopen to try again." });
    try {
      if (typeof Worker === "undefined") finish(rankUpgrades(request));
      else {
        worker = new Worker(new URL("../tree/recommendedUpgrades.worker.ts", import.meta.url), { type: "module" });
        worker.onmessage = ({ data }: MessageEvent<UpgradeResult>) => finish(data);
        worker.onerror = error;
        worker.postMessage(request);
      }
    } catch {
      error();
    }
    return () => { active = false; worker?.terminate(); };
  }, [request]);

  // Never expose a prior tree's results while a new worker is running.
  const current = result && result.request === request ? result.value : undefined;
  const matches = useMemo(() => current ? upgradesWithinBudget(current.upgrades, limit) : [], [current, limit]);
  const heatmap = useMemo(() => heat && matches.length ? new Map(matches.map(item =>
    [item.id, { ...item, intensity: item.perPoint / matches[0].perPoint }])) : undefined, [heat, matches]);
  const top = matches.slice(0, 5);
  const selected = selection && top.includes(selection) ? selection : undefined;
  function returnToList() {
    selectedButton.current?.focus({ preventScroll: true });
    selectedButton.current?.scrollIntoView({ block: "center" });
  }
  const preview = useMemo(() => selected && ({
    nodes: new Set(selected.path.slice(1)), edges: edgeKeysFromNodePath(selected.path),
  }), [selected]);
  return {
    open, setOpen, heat, setHeat, limit, remaining, heatmap, top, selected, setSelection, preview, selectedButton, returnToList,
    setBudget: (value: number) => {
      if (selection && selection.cost > value) setSelection(undefined);
      setBudget(value);
    },
    count: matches.length, message: message ?? current?.error, loading: !!request && !current,
    nextCost: current?.upgrades.reduce((min, row) => Math.min(min, row.cost), Infinity),
  };
}
