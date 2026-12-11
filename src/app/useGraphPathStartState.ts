import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import {
  buildClassStartOptions,
  withClassStartDisplayNames,
} from "../tree/classStartAliases";
import { loadPublicTreeGraph } from "../tree/loadPublicTreeGraph";
import { sampleGraph } from "../tree/sampleGraph";
import { passiveOverridesFor, withPassiveOverrides } from "../tree/passiveOverrides";
import type { TreeGraph } from "../tree/types";

export type GraphLoadStatus = "loading" | "loaded" | "fallback";

type UseGraphPathStartStateOptions = {
  initialGraph?: TreeGraph;
  loadGraph?: () => Promise<TreeGraph>;
};

export function useGraphPathStartState({
  initialGraph = sampleGraph,
  loadGraph = loadPublicTreeGraph,
}: UseGraphPathStartStateOptions = {}) {
  const [sourceGraph, setGraph] = useState<TreeGraph>(initialGraph);
  const baseGraph = useMemo(() => withClassStartDisplayNames(sourceGraph), [sourceGraph]);
  const [graphLoadStatus, setGraphLoadStatus] = useState<GraphLoadStatus>("loading");
  const [selectedClassStartId, setSelectedClassStartId] = useState<string | undefined>();
  const [pathStartNodeId, setPathStartNodeId] = useState<string | undefined>();

  const classStartOptions = useMemo(
    () => buildClassStartOptions(baseGraph),
    [baseGraph],
  );
  const selectedClassStartOption = useMemo(
    () => (selectedClassStartId
      ? classStartOptions.find((option) => option.id === selectedClassStartId)
      : undefined),
    [classStartOptions, selectedClassStartId],
  );
  const selectedAscendancy = selectedClassStartOption?.ascendancy;
  const graph = useMemo(() =>
    withPassiveOverrides(baseGraph, passiveOverridesFor(baseGraph, selectedClassStartOption)),
  [baseGraph, selectedClassStartOption]);

  useLayoutEffect(() => {
    const currentOption = selectedClassStartId
      ? classStartOptions.find((option) => option.id === selectedClassStartId)
      : undefined;
    const nextOption = currentOption
      ?? (pathStartNodeId ? classStartOptions.find((option) => option.nodeId === pathStartNodeId) : undefined)
      ?? classStartOptions[0];

    if (nextOption?.id !== selectedClassStartId) {
      setSelectedClassStartId(nextOption?.id);
    }
    if (nextOption?.nodeId !== pathStartNodeId) {
      setPathStartNodeId(nextOption?.nodeId);
    }
  }, [classStartOptions, pathStartNodeId, selectedClassStartId]);

  useEffect(() => {
    let active = true;

    loadGraph()
      .then((loaded) => {
        if (!active) return;
        setGraph(loaded);
        setGraphLoadStatus("loaded");
      })
      .catch(() => {
        if (!active) return;
        setGraph(initialGraph);
        setGraphLoadStatus("fallback");
      });

    return () => {
      active = false;
    };
  }, [initialGraph, loadGraph]);

  return {
    baseGraph,
    graph,
    graphLoadStatus,
    classStartOptions,
    selectedClassStartId,
    setSelectedClassStartId,
    selectedClassStartOption,
    selectedAscendancy,
    pathStartNodeId,
    setPathStartNodeId,
  };
}
