import { useEffect, useMemo, useRef, useState } from "react";
import { catalog, type Spectre } from "./spectreCatalog";
import type { SupportResult, SupportSearch, SupportGoal } from "./spectreSupportSearch";
import { applySupportResult, copiesFor, presetSupports } from "./spectreSupportCache";
import type { PotentialRequest, PotentialResponse } from "./spectrePotential.worker";

type Progress = { key: string; completed: number; error?: boolean };
const indexById = new Map(catalog.entries.map((entry, i) => [entry.id, i]));

export function useSupportedPotential(entries: Spectre[], enabled: boolean, goal: SupportGoal, cfg: SupportSearch) {
  const [progress, setProgress] = useState<Progress>();
  const [retry, setRetry] = useState(0);
  const cache = useRef(new Map<string, SupportResult>());
  const key = JSON.stringify([cfg, retry]);
  const task = useMemo(() => {
    if (!enabled) return;
    const prefix = JSON.stringify([cfg.movementMode, cfg.types, cfg.options]);
    const results = new Map<string, SupportResult>();
    const missing = new Map<number, string>();
    for (const entry of catalog.entries) {
      const id = prefix + "|" + entry.id + "|" + copiesFor(entry, cfg);
      const prior = presetSupports(entry, cfg) ?? cache.current.get(id);
      if (prior) results.set(entry.id, prior);
      else missing.set(indexById.get(entry.id)!, id);
    }
    return { results, missing };
  }, [cfg, enabled, retry]);

  useEffect(() => {
    if (!task?.missing.size) return;
    const { missing, results } = task;
    const workers: Worker[] = [];
    let closed = false;
    const stop = () => { closed = true; workers.forEach(w => w.terminate()); };
    const fail = () => { stop(); setProgress({ key, completed: results.size, error: true }); };
    const timer = window.setTimeout(() => {
      try {
        const count = Math.min(missing.size, Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)));
        const indices = [...missing.keys()];
        for (let i = 0; i < count; i++) {
          const worker = new Worker(new URL("./spectrePotential.worker.ts", import.meta.url), { type: "module" });
          workers.push(worker);
          worker.onerror = fail;
          worker.onmessage = ({ data: { index, result } }: MessageEvent<PotentialResponse>) => {
            if (closed) return;
            results.set(catalog.entries[index].id, result);
            if (cache.current.size > 10000) cache.current.clear();
            cache.current.set(missing.get(index)!, result);
            if (results.size === catalog.entries.length || results.size % 10 === 0) setProgress({ key, completed: results.size });
          };
          worker.postMessage({ config: cfg, indices: indices.filter((_, n) => n % count === i) } satisfies PotentialRequest);
        }
      } catch { fail(); }
    }, 250);
    return () => { window.clearTimeout(timer); stop(); };
  }, [task, cfg, key]);

  const completed = task?.results.size ?? 0;
  const pending = Boolean(task && completed < catalog.entries.length);
  const ranked = useMemo(() => !task || pending ? entries : entries.map(e =>
    applySupportResult(e, cfg, task.results.get(e.id)!, goal)), [entries, task, pending, cfg, goal]);
  return { ranked, pending, completed, failed: progress?.key === key && progress.error, retry: () => setRetry(x => x + 1) };
}
