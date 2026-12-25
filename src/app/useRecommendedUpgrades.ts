import { useEffect, useMemo, useRef, useState } from "react";
import type { AllocatedTreeScoreInputs } from "../tree/allocatedTreeScore";
import { rankUpgrades, remainingPoints, upgradesWithinBudget, type Upgrade, type UpgradeRequest, type UpgradeResult } from "../tree/recommendedUpgrades";
import { edgeKeysFromNodePath } from "./allocationPlan";
import type { RankMessage, RankingReply } from "../tree/upgradeSession";

type Result = { request: UpgradeRequest; value: UpgradeResult; through: number };

export function useRecommendedUpgrades(input: AllocatedTreeScoreInputs, mainLimit: number, paused?: string) {
  const [open, setOpen] = useState(false);
  const [heat, setHeat] = useState(false);
  const [budget, setBudget] = useState(5);
  const [result, setResult] = useState<Result>();
  const [selection, select] = useState<{ request: UpgradeRequest; item: Upgrade }>();
  const worker = useRef<Worker | undefined>(undefined);
  const serial = useRef(0);
  const latest = useRef<Result | undefined>(undefined);
  const budgetRef = useRef(budget);
  budgetRef.current = budget;
  const selectedButton = useRef<HTMLButtonElement>(null);
  const remaining = remainingPoints({ input, mainLimit });
  const limit = Math.min(budget, remaining);
  const message = paused ?? (!input.rootNodeId ? "Choose a path start to see upgrades."
    : !remaining ? "No main passive points remaining."
    : input.settings.mode !== "weighted" ? "Select Build Focus above and choose an effect to rank nearby passives."
    : !input.settings.preferences.length ? "Choose a skill preset or an effect in Build Focus above." : undefined);
  const request = useMemo(() => ({ input, mainLimit }), [input, mainLimit]);
  const active = open && !message;
  useEffect(() => () => {
    worker.current?.terminate();
    worker.current = undefined;
    latest.current = undefined;
  }, [input.graph]);

  useEffect(() => {
    select(undefined);
    if (!active) return;
    if (latest.current?.request === request && latest.current.through === Infinity && !latest.current.value.error) return;
    const id = ++serial.current;
    function finish(value: UpgradeResult, through = Infinity) {
      if (id !== serial.current) return;
      const next = { request, value, through };
      latest.current = next;
      setResult(next);
    }
    const error = () => {
      if (id !== serial.current) return;
      worker.current?.terminate();
      worker.current = undefined;
      finish({ upgrades: [], error: "Could not rank upgrades. Close and reopen to try again." });
    };
    try {
      if (typeof Worker === "undefined") finish(rankUpgrades(request));
      else {
        const { graph, ...build } = request.input;
        const snapshot = worker.current ? undefined : graph;
        const channel = worker.current ??= new Worker(new URL("../tree/recommendedUpgrades.worker.ts", import.meta.url), { type: "module" });
        channel.onmessage = ({ data }: MessageEvent<RankingReply>) => {
          if (data.id === id) finish(data.result, data.through);
        };
        channel.onerror = error;
        channel.postMessage({ id, input: build, mainLimit: request.mainLimit,
          budget: budgetRef.current, graph: snapshot } satisfies RankMessage);
      }
    } catch {
      error();
    }
    return () => { serial.current++; };
  }, [active, request]);

  // Never expose a prior tree's results while a new worker is running.
  const current = active && result?.request === request && limit <= result.through ? result.value : undefined;
  const matches = useMemo(() => current ? upgradesWithinBudget(current.upgrades, limit) : [], [current, limit]);
  const heatmap = useMemo(() => heat && matches.length ? new Map(matches.map(item =>
    [item.id, { ...item, intensity: item.perPoint / matches[0].perPoint }])) : undefined, [heat, matches]);
  const top = matches.slice(0, 5);
  const selected = selection?.request === request ? top.find(row => row.id === selection.item.id) : undefined;
  function returnToList() {
    selectedButton.current?.focus({ preventScroll: true });
    selectedButton.current?.scrollIntoView({ block: "center" });
  }
  const preview = useMemo(() => selected && ({
    nodes: new Set(selected.path.slice(1)), edges: edgeKeysFromNodePath(selected.path),
  }), [selected]);
  return {
    open, setOpen, heat, setHeat, limit, remaining, heatmap, top, selected, preview, selectedButton, returnToList,
    setSelection: (item?: Upgrade) => select(item && { request, item }),
    setBudget: (value: number) => {
      if (selection && selection.item.cost > value) select(undefined);
      setBudget(value);
    },
    count: matches.length, message: message ?? current?.error, loading: active && !current,
    nextCost: current?.upgrades.reduce((min, row) => Math.min(min, row.cost), Infinity),
  };
}
