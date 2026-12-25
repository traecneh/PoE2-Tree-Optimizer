import { useEffect, useMemo, useRef, useState } from "react";
import type { BuildGoalsOptimizeRequest } from "../tree/buildGoalsOptimizer";
import { countMainPassivePoints } from "../tree/passivePointBudget";
import { compareSplitPersonality, validateSplitRoute, type SplitComparison } from "../tree/splitPersonalityOptimizer";

type Outcome = { comparison?: SplitComparison; error?: string };
type Run = Outcome & { request: BuildGoalsOptimizeRequest; replan: boolean; running: boolean };

export function useSplitPlanner(request?: BuildGoalsOptimizeRequest) {
  const [state, setState] = useState<Run>();
  const current = useRef<Worker | undefined>(undefined);
  const run = state?.request === request ? state : undefined;
  const comparison = run?.comparison;
  const best = comparison?.route;
  const beneficial = best && comparison && (comparison.baseline === undefined || best.points < comparison.baseline);
  const unchanged = !!best && !!request && request.splitPersonality?.classId === best.jewel.classId
    && request.splitPersonality.socketId === best.jewel.socketId && best.nodeIds.length === request.baseNodeIds.length
    && best.nodeIds.every(id => request.baseNodeIds.includes(id));
  const route = beneficial && !unchanged && best.points <= comparison.limit ? best : undefined;
  const preview = useMemo(() => route && ({
    nodes: new Set(route.nodeIds), edges: new Set(route.edges),
  }), [route]);

  function cancel() {
    current.current?.terminate();
    current.current = undefined;
    setState(undefined);
  }
  useEffect(() => {
    setState(undefined);
    return () => {
      current.current?.terminate();
      current.current = undefined;
    };
  }, [request]);

  function compare(replan = false) {
    if (!request) return;
    cancel();
    const complete = ({ comparison, error }: Outcome) => {
      current.current?.terminate();
      current.current = undefined;
      const route = comparison?.route;
      if (comparison && route && route.points <= comparison.limit) error = validateSplitRoute(request, route, replan);
      setState({ request, replan, running: false, comparison: error ? undefined : comparison, error });
    };
    setState({ request, replan, running: true });
    try {
      if (typeof Worker === "undefined") {
        complete({ comparison: compareSplitPersonality(request, replan) });
        return;
      }
      const worker = new Worker(new URL("../tree/splitPersonality.worker.ts", import.meta.url), { type: "module" });
      current.current = worker;
      worker.onmessage = ({ data }: MessageEvent<Outcome>) => {
        if (current.current === worker) complete(data);
      };
      worker.onerror = () => {
        if (current.current === worker) complete({ error: "Jewel search stopped. Try again with fewer goals." });
      };
      worker.postMessage({ request, replan });
    } catch (error) {
      complete({ error: error instanceof Error ? error.message : "Could not start jewel search." });
    }
  }

  return {
    run, preview, route, compare, cancel, unchanged,
    paid: request ? countMainPassivePoints(request.graph, request.baseNodeIds) : 0,
  };
}
