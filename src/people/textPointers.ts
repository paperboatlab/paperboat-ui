import { advance, type Motion, namePosition, still, type Target } from "./textPointerModel.ts";

export type TextPointer = {
  id: string;
  name: string;
  color: string;
  pos: number;
  edge: { left: number; top: number; bottom: number };
};

// Only inspect nearby text runs. A range over whole elements includes their
// block boxes and would treat the empty ends of wrapped lines as occupied.
function nearby(content: HTMLElement, y: number, radius: number) {
  const rows: DOMRect[] = [];
  const near = (r: DOMRect) => r.bottom >= y - radius && r.top <= y + radius;
  const range = document.createRange();
  function visit(parent: Node) {
    for (const node of parent.childNodes) {
      if (node instanceof Element) {
        const rect = node.getBoundingClientRect();
        if (!near(rect)) continue;
        if (!node.childNodes.length || node.getAttribute("contenteditable") === "false") rows.push(rect);
        else visit(node);
      } else if (node instanceof Text) {
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) if (rect.width && near(rect)) rows.push(rect);
      }
    }
  }
  visit(content);
  return rows;
}

function marker() {
  const dot = document.createElement("span");
  dot.className = "peer-pointer pb-text-pointer";
  const trail = document.createElement("span");
  trail.className = "pb-pointer-trail";
  dot.append(trail);
  const label = document.createElement("span");
  label.className = "pb-pointer-name";
  label.setAttribute("aria-hidden", "true");
  return { dot, trail, label };
}

type Pointer = ReturnType<typeof marker> & {
  motion: Motion;
  target: Target;
  scale: number;
  width: number;
  diameter: number;
};

function paint(p: Pointer) {
  const { dot, trail, label, motion: m, diameter } = p;
  dot.style.transform = `translate(${m.x - diameter / 2}px,${m.y}px)`;
  dot.style.opacity = String(m.opacity);
  label.style.opacity = m.fadingOut ? "0" : String(m.opacity);
  const length = Math.abs(m.length);
  trail.style.width = `${length}px`;
  trail.style.opacity = String(length / 30);
  trail.style.transform = `scaleX(${m.length > 0 ? -1 : 1})`;
}

/** Reuse each peer's marker across overlay rebuilds. Pass [] on teardown.
 * A padded editor can lend its outside right margin to a vertical label.
 */
export function textPointers(
  layer: HTMLElement,
  content: HTMLElement,
  options: { viewport: Element; rightMargin?: boolean; gutter?: () => number },
) {
  const { viewport, rightMargin } = options;
  let scrollLeft = viewport.scrollLeft,
    scrollTop = viewport.scrollTop;
  const peers = new Map<string, Pointer>();
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  function tick() {
    frame = 0;
    const time = performance.now();
    for (const p of peers.values()) {
      p.motion = media.matches ? still(p.target, time) : advance(p.motion, p.target, time);
      paint(p);
      if ((p.motion.x !== p.target.x || p.motion.opacity < 1 || p.motion.fadingOut) && !frame)
        frame = requestAnimationFrame(tick);
    }
  }
  return (points: TextPointer[]) => {
    cancelAnimationFrame(frame);
    if (!points.length) {
      for (const { dot, label } of peers.values()) {
        dot.remove();
        label.remove();
      }
      peers.clear();
      return;
    }
    const active = new Set<string>();
    const scrolled = scrollLeft !== viewport.scrollLeft || scrollTop !== viewport.scrollTop;
    scrollLeft = viewport.scrollLeft;
    scrollTop = viewport.scrollTop;
    const area = layer.getBoundingClientRect();
    const clip = viewport.getBoundingClientRect();
    const bounds = {
      left: Math.max(area.left, options.gutter?.() ?? clip.left),
      right: Math.min(area.right, clip.right),
      top: Math.max(0, area.top, clip.top),
      bottom: Math.min(innerHeight, area.bottom, clip.bottom),
    };
    const scale = area.width / layer.offsetWidth;
    const time = performance.now();
    for (const { id, name, color, pos, edge } of points) {
      const mid = (edge.top + edge.bottom) / 2;
      if (!scale || edge.left < bounds.left || edge.left > bounds.right || mid < bounds.top || mid > bounds.bottom)
        continue;
      const rows = nearby(content, mid, 80 * scale);
      let bottom = edge.bottom;
      let next = Infinity;
      for (const r of rows) {
        if (r.top <= mid && r.bottom > mid) bottom = Math.max(bottom, r.bottom);
        if (r.top > mid) next = Math.min(next, r.top);
      }
      const diameter = Math.max(3, Math.min(7, (next - bottom) / scale));
      const target = { x: (edge.left - area.left) / scale, y: (bottom - area.top) / scale, pos };
      const old = peers.get(id);
      const p = old ?? { ...marker(), target, motion: still(target, time), diameter, scale, width: area.width };
      active.add(id);
      peers.set(id, p);
      const { dot, label } = p;
      layer.append(dot, label);
      dot.dataset.name = name;
      dot.style.color = label.style.color = color;
      dot.style.height = dot.style.width = `${diameter}px`;
      label.textContent = name;
      label.classList.remove("vertical");
      const size = label.getBoundingClientRect();
      const place = namePosition(rows, bounds, edge.left, bottom + (diameter * scale) / 2, size.width, size.height);
      if (place) {
        label.style.left = `${(place.left - area.left) / scale}px`;
        label.style.top = `${(place.top - area.top) / scale}px`;
      } else {
        label.classList.add("vertical");
        // Use the outer padding of the note or the blank edge of the code gutter.
        if (rightMargin) layer.parentElement?.append(label);
        label.style.left = rightMargin ? "calc(100% + 6px)" : "0";
        label.style.top = `${(Math.max(bounds.top, Math.min(bottom - size.width / 2, bounds.bottom - size.width)) - area.top) / scale}px`;
      }
      // A stationary anchor can move because the viewport scrolled or reflowed.
      if (
        scrolled ||
        media.matches ||
        p.scale !== scale ||
        p.width !== area.width ||
        (pos === p.target.pos && (target.x !== p.target.x || target.y !== p.target.y))
      ) {
        p.motion = still(target, time);
      } else if (p.motion.x === p.target.x && !p.motion.fadingOut && p.motion.opacity === 1) {
        p.motion.time = time;
      }
      Object.assign(p, { target, diameter, scale, width: area.width });
    }
    for (const [id, p] of peers)
      if (!active.has(id)) {
        p.dot.remove();
        p.label.remove();
        peers.delete(id);
      }
    tick();
  };
}
