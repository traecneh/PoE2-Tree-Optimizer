import { expect, it } from "vitest";
import { visibleIconIds } from "./treeDetail";

it("loads readable art in and just outside the viewport, accounting for zoom and pan", () => {
  const item = (id: string, x: number, y: number, iconSize = 16) => ({
    node: { id, position: { x, y }, flags: { small: true }, stats: [] }, visual: { iconSize },
  });
  const nodes = [item("center", 300, 200), item("tiny", 300, 200, 15),
    item("overscan", 680, 200), item("left", 0, 200), item("above", 300, -400), item("below", 300, 620)];
  expect([...visibleIconIds(nodes, { x: -100, y: 0, scale: .5 }, 200, 200)]).toEqual(["center", "overscan"]);
  expect([...visibleIconIds(nodes, { x: -200, y: -100, scale: 1 }, 200, 200)]).toEqual(["center", "tiny"]);
  expect([...visibleIconIds(nodes, { x: 0, y: -100, scale: 1 }, 200, 200)]).toEqual(["left"]);
});
