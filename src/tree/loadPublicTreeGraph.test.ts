import { expect, it, vi } from "vitest";
import { sharedTreeLoader } from "./loadPublicTreeGraph";
import type { TreeGraph } from "./types";

it("shares pending and resolved tree requests between the optimizer and search, retrying failed loads", async () => {
  const graph = { gameVersion: "fixture" } as TreeGraph;
  const load = vi.fn(async () => graph).mockRejectedValueOnce(new Error("offline"));
  const get = sharedTreeLoader(load);
  await expect(get()).rejects.toThrow("offline");
  const optimizer = get();
  expect(get()).toBe(optimizer);
  expect(await optimizer).toBe(graph);
  expect(await get()).toBe(graph);
  expect(load).toHaveBeenCalledTimes(2);
});
