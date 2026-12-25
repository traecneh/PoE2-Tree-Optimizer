import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { TreeNode } from "../tree/types";

type ButtonNode = {
  node: TreeNode;
  label: string;
  typeClass: string;
  visual: { frameRadius: number };
};

type TreeButton = {
  renderedNode: ButtonNode;
  classes: string;
  selected: boolean;
  art: ReactNode;
};

const svgNamespace = "http://www.w3.org/2000/svg";
// Keep each background update small on low-power devices.
const batchSize = 320;
const expandOnHit = new WeakMap<Element, () => void>();

// SVG does the hit testing for a batch, including its transparent stroke.
// Materialize the actual targets on first contact, before handling that event.
export function pointerButton(event: { target: EventTarget | null; clientX: number; clientY: number }) {
  let target = event.target instanceof Element ? event.target : null;
  const expand = target && expandOnHit.get(target);
  if (expand) {
    expand();
    target = document.elementFromPoint(event.clientX, event.clientY);
  }
  return target?.closest<SVGGraphicsElement>("[data-node-id]");
}

export function DenseButtons({ nodes, buttons, scale }: {
  nodes: ButtonNode[];
  buttons: TreeButton[];
  scale: number;
}) {
  const host = useRef<SVGGElement>(null);
  const layer = useRef<ReturnType<typeof createLayer> | undefined>(undefined);
  useLayoutEffect(() => {
    const next = createLayer(host.current!, nodes, scale);
    layer.current = next;
    return next.dispose;
  }, [nodes, scale]);

  useLayoutEffect(() => {
    layer.current!.update(buttons);
  }, [buttons, nodes, scale]);

  const artwork = [];
  for (let i = 0; i < buttons.length; i++) {
    const { renderedNode: { node }, classes, art } = buttons[i];
    if (!art) continue;
    artwork.push(
      <g key={node.id} data-index={i} className={`node-art ${classes}`} aria-hidden="true"
        data-ascendancy-id={node.flags.ascendancy ? node.ascendancy?.id : undefined}
        transform={`translate(${node.position.x} ${node.position.y})`}>{art}</g>,
    );
  }
  return <g ref={host}>{artwork}</g>;
}

function createLayer(host: SVGGElement, nodes: ButtonNode[], scale: number) {
  const template = document.createElementNS(svgNamespace, "circle");
  template.setAttribute("role", "button");
  template.setAttribute("tabindex", "0");
  template.setAttribute("aria-pressed", "false");
  template.setAttribute("stroke-width", String(32 * scale));
  const circles: SVGCircleElement[] = [];
  let previous: TreeButton[] = [];
  const pending = new Map<number, () => void>();
  let task: number | undefined;

  function createButton(index: number, button: TreeButton) {
    const { node, label, visual } = nodes[index];
    const circle = template.cloneNode() as SVGCircleElement;
    circles[index] = circle;
    circle.setAttribute("data-node-id", node.id);
    if (node.flags.ascendancy && node.ascendancy) circle.setAttribute("data-ascendancy-id", node.ascendancy.id);
    circle.setAttribute("aria-label", label);
    circle.setAttribute("cx", String(node.position.x));
    circle.setAttribute("cy", String(node.position.y));
    circle.setAttribute("r", String(visual.frameRadius));
    sync(circle, button);
    return circle;
  }

  function sync(circle: SVGCircleElement, { classes, selected, renderedNode, art }: TreeButton, before?: TreeButton) {
    circle.setAttribute("class", `tree-node ${classes} ${art ? "node-hit-target" : "tree-dot"}`);
    if (selected || before?.selected) circle.setAttribute("aria-pressed", String(selected));
    if (!art && !before?.art) return;
    circle.setAttribute("r", String(renderedNode.visual.frameRadius + (art ? 16 * scale : 0)));
    if (art) circle.removeAttribute("stroke-width");
    else circle.setAttribute("stroke-width", String(32 * scale));
  }

  function mount(buttons: TreeButton[]) {
    const fragment = document.createDocumentFragment();
    const batch = nodes.length > batchSize && typeof requestIdleCallback === "function";
    for (let start = 0; start < buttons.length; start += batchSize) {
      const stop = Math.min(start + batchSize, buttons.length);
      const paths = new Map<string, { r: number; d: string }>();
      const hits = new Map<number, string>();
      const group = document.createElementNS(svgNamespace, "g");
      fragment.appendChild(group);
      for (let i = start; i < stop; i++) {
        const button = buttons[i];
        const { node, visual } = nodes[i];
        // Keep both ends natively focusable. Tab and Shift+Tab from either
        // side enter a real button and reveal the rest of its range on focus.
        if (!batch || i === start || i === stop - 1 || button.art || node.flags.ascendancy) {
          fragment.appendChild(createButton(i, button));
          continue;
        }
        const { x, y } = node.position;
        const r = visual.frameRadius;
        // A zero-length round stroke draws an exact disc without parsing arcs.
        const marker = `M${x} ${y}h0`;
        // Special types use their own colour regardless of the stat accent.
        const type = nodes[i].typeClass;
        const paint = type === "small" || type === "attribute" ? button.classes : type;
        const path = paths.get(paint);
        if (path) path.d += marker;
        else paths.set(paint, { r, d: marker });
        hits.set(r, (hits.get(r) ?? "") + marker);
      }
      if (!paths.size) {
        group.remove();
        continue;
      }

      // Restore the original tab and paint order without moving focused buttons.
      const expand = () => {
        if (!pending.delete(start)) return;
        // Insert before the next button, never between a button and its art.
        for (let i = stop - 2; i >= start; i--) {
          if (!circles[i]) circles[i + 1].before(createButton(i, previous[i]));
        }
        group.remove();
      };
      pending.set(start, expand);
      group.setAttribute("stroke-linecap", "round");
      for (const [classes, { r, d }] of paths) {
        const path = document.createElementNS(svgNamespace, "path");
        path.setAttribute("class", `dot-batch ${classes}`);
        path.setAttribute("stroke-width", String(2 * r));
        path.setAttribute("d", d);
        group.appendChild(path);
      }
      for (const [r, d] of hits) {
        const path = document.createElementNS(svgNamespace, "path");
        path.setAttribute("class", "dot-hits");
        path.setAttribute("stroke-width", String(2 * r + 32 * scale));
        path.setAttribute("d", d);
        expandOnHit.set(path, expand);
        group.appendChild(path);
      }
    }
    host.prepend(fragment);
    if (pending.size) {
      host.addEventListener("focus", onFocus, true);
      task = requestIdleCallback(warm);
    }
  }

  function onFocus(event: FocusEvent) {
    if (!pending.size) return;
    const index = circles.indexOf(event.target as SVGCircleElement);
    if (index >= 0) pending.get(index - index % batchSize)?.();
  }

  function warm() {
    pending.values().next().value?.();
    if (pending.size) task = requestIdleCallback(warm);
    else host.removeEventListener("focus", onFocus, true);
  }

  function update(buttons: TreeButton[]) {
    if (!previous.length) mount(buttons);
    else for (let i = 0; i < buttons.length; i++) {
      const button = buttons[i];
      const before = previous[i];
      if (before.classes === button.classes && !!before.art === !!button.art) continue;
      if (!circles[i]) {
        // A hover path can cross many batches. Promote just the highlighted
        // node, in its original position, leaving unrelated dots batched.
        let next = i + 1;
        while (!circles[next]) next++; // Each range ends with a native circle.
        circles[next].before(createButton(i, button));
      } else sync(circles[i], button, before);
    }
    for (const art of host.querySelectorAll<SVGGElement>(":scope > .node-art")) {
      const circle = circles[Number(art.dataset.index)];
      if (circle.nextSibling !== art) circle.after(art);
    }
    previous = buttons;
  }

  function dispose() {
    if (task !== undefined) cancelIdleCallback(task);
    host.removeEventListener("focus", onFocus, true);
    pending.clear();
    for (const child of host.querySelectorAll(":scope > :not(.node-art)")) child.remove();
  }

  return { update, dispose };
}
