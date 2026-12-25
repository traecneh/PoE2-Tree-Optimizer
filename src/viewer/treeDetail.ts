import type { TreeNode } from "../tree/types";

// Only request art when the icon is large enough to read. Include a margin
// around the viewport so small pans don't cause constant image churn.
const minimumIconPixels = 8;
const overscan = 80;

export function visibleIconIds(
  nodes: readonly { node: TreeNode; visual: { iconSize: number } }[],
  view: { x: number; y: number; scale: number },
  width: number, height: number,
) {
  const ids = new Set<string>();
  for (const { node, visual } of nodes) {
    const size = visual.iconSize * view.scale;
    if (size < minimumIconPixels) continue;
    const x = node.position.x * view.scale + view.x;
    const y = node.position.y * view.scale + view.y;
    const pad = overscan + size / 2;
    if (x >= -pad && y >= -pad && x <= width + pad && y <= height + pad) ids.add(node.id);
  }
  return ids;
}
