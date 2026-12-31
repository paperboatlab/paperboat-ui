import type { CursorRect } from "../dialogs/cursorIndicatorModel.ts";
import { advance, type Motion, namePositions, still, type Target } from "./textPointerModel.ts";

export type TextPointer = {
  id: string;
  name: string;
  /** The name stands elsewhere (at the caret of what they have marked): this pointer is a dot alone. */
  quiet?: boolean;
  color: string;
  pos: number;
  edge: { left: number; top: number; bottom: number };
};

// The editor roots lay out blocks in document order. Skip offscreen blocks,
// then measure text runs rather than the boxes of whole wrapped paragraphs.
function nearby(content: HTMLElement, top: number, bottom: number, singleLineHeight = 0) {
  const rows: DOMRect[] = [];
  const range = document.createRange();
  let budget = 640;
  function visit(parent: Node, first = 0) {
    for (let i = first; i < parent.childNodes.length; i++) {
      if (--budget < 0 || rows.length >= 384) return false;
      const node = parent.childNodes[i];
      if (node instanceof Element) {
        const rect = node.getBoundingClientRect();
        if (rect.top > bottom && parent === content) break;
        if (rect.bottom < top || rect.top > bottom || !rect.height) continue;
        if (!node.childNodes.length || node.getAttribute("contenteditable") === "false") rows.push(rect);
        else if (node.childNodes.length > 12 && rect.height <= singleLineHeight) {
          // A highlighted line may have hundreds of adjacent tokens. Its
          // range bounds preserve the empty ends without visiting each token.
          range.selectNodeContents(node);
          rows.push(range.getBoundingClientRect());
        } else if (!visit(node)) return false;
      } else if (node instanceof Text) {
        // Bound the rect list even for a single very long paragraph.
        if (node.length > 4096) {
          const offset = (y: number) => {
            let from = 0,
              to = node.length;
            while (from < to) {
              const mid = (from + to) >>> 1;
              range.setStart(node, mid);
              range.setEnd(node, mid + 1);
              if (range.getBoundingClientRect().bottom < y) from = mid + 1;
              else to = mid;
            }
            return from;
          };
          const start = offset(top);
          const end = offset(bottom + 64);
          if (end - start > 8192) return false;
          range.setStart(node, start);
          range.setEnd(node, end);
        } else range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (rect.top > bottom) break;
          if (rect.width && rect.bottom >= top) rows.push(rect);
          if (rows.length >= 384) return false;
        }
      }
    }
    return true;
  }
  let first = 0,
    end = content.childNodes.length;
  while (first < end) {
    const mid = (first + end) >>> 1;
    const block = content.childNodes[mid];
    if (!(block instanceof Element)) break;
    if (block.getBoundingClientRect().bottom < top) first = mid + 1;
    else end = mid;
  }
  visit(content, first);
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
  dot.append(label);
  return { dot, trail, label };
}

type Pointer = ReturnType<typeof marker> & {
  motion: Motion;
  target: Target;
  scale: number;
  diameter: number;
  area: DOMRect;
  bounds: CursorRect;
  width: number;
  height: number;
};

function dotRect({ motion, diameter }: Pointer): CursorRect {
  return { left: motion.x - diameter / 2, right: motion.x + diameter / 2, top: motion.y, bottom: motion.y + diameter };
}

function paint(p: Pointer, rect: CursorRect, name: CursorRect) {
  const { dot, trail, label, motion: m } = p;
  dot.style.transform = `translate(${rect.left}px,${rect.top}px)`;
  dot.style.opacity = String(m.opacity);
  // A web font may replace the fallback between measurement and paint.
  // Keep the near edge attached even while its intrinsic width changes.
  const left = name.right - m.x < m.x - name.left;
  const dx = (left ? name.right : name.left) - rect.left;
  label.style.transform = `translate(${dx}px,${name.top - rect.top}px)${left ? " translateX(-100%)" : ""}`;
  const length = Math.abs(m.length);
  trail.style.width = `${length}px`;
  trail.style.opacity = String(length / 30);
  trail.style.transform = `scaleX(${m.length > 0 ? -1 : 1})`;
}

/** Reuse each peer's marker across overlay rebuilds. Pass [] on teardown. */
export function textPointers(
  layer: HTMLElement,
  content: HTMLElement,
  options: { viewport: Element; gutter?: () => number },
) {
  const { viewport } = options;
  let scrollLeft = viewport.scrollLeft,
    scrollTop = viewport.scrollTop;
  const peers = new Map<string, Pointer>();
  let ordered: Pointer[] = [];
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  function paintAll() {
    const dots = ordered.map(dotRect);
    const names = namePositions(dots, ordered);
    for (const [i, p] of ordered.entries()) paint(p, dots[i], names[i]);
  }
  // Update collision bounds on font swaps, including while pointers rest.
  const sizes = new ResizeObserver((entries) => {
    let changed = false;
    for (const entry of entries) {
      const p = ordered.find((peer) => peer.label === entry.target);
      const size = entry.borderBoxSize[0];
      if (!p || !size || (p.width === size.inlineSize && p.height === size.blockSize)) continue;
      p.width = size.inlineSize;
      p.height = size.blockSize;
      changed = true;
    }
    if (changed) paintAll();
  });
  function tick() {
    frame = 0;
    const time = performance.now();
    for (const p of ordered) {
      p.motion = media.matches ? still(p.target, time) : advance(p.motion, p.target, time);
      if ((p.motion.x !== p.target.x || p.motion.opacity < 1 || p.motion.fadingOut) && !frame)
        frame = requestAnimationFrame(tick);
    }
    paintAll();
  }
  return (points: TextPointer[]) => {
    cancelAnimationFrame(frame);
    if (!points.length) {
      for (const { dot } of peers.values()) dot.remove();
      sizes.disconnect();
      peers.clear();
      ordered = [];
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
    // Rounding offsetWidth at fractional zoom can move the badge several
    // lines in a long scrolled document.
    const scale = (layer as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || area.width / layer.offsetWidth;
    const time = performance.now();
    const localBounds = {
      left: (bounds.left - area.left) / scale,
      right: (bounds.right - area.left) / scale,
      top: (bounds.top - area.top) / scale,
      bottom: (bounds.bottom - area.top) / scale,
    };
    const measuredRows = new Map<number, ReturnType<typeof nearby>>();
    for (const { id, name, quiet, color, pos, edge } of points) {
      const mid = (edge.top + edge.bottom) / 2;
      if (
        !area.width ||
        !area.height ||
        !scale ||
        edge.left < bounds.left ||
        edge.left > bounds.right ||
        mid < bounds.top ||
        mid > bounds.bottom
      )
        continue;
      const lineHeight = edge.bottom - edge.top;
      const rows =
        measuredRows.get(mid) ??
        nearby(content, edge.top, edge.bottom + Math.max(lineHeight, 8 * scale), lineHeight * 1.5);
      measuredRows.set(mid, rows);
      let bottom = edge.bottom;
      let next = Infinity;
      for (const r of rows) {
        if (r.top <= mid && r.bottom > mid) bottom = Math.max(bottom, r.bottom);
        if (r.top > mid) next = Math.min(next, r.top);
      }
      const diameter = Math.max(3, Math.min(7, (next - bottom) / scale));
      // The line may still be in view while its descenders put the entire
      // marker beyond the clip. Discard its label and motion together.
      if (bottom >= bounds.bottom || bottom + diameter * scale <= bounds.top) continue;
      const target = { x: (edge.left - area.left) / scale, y: (bottom - area.top) / scale, pos };
      const old = peers.get(id);
      const { dot, trail, label } = old ?? marker();
      active.add(id);
      layer.append(dot);
      dot.dataset.name = name;
      dot.style.color = color;
      dot.style.height = dot.style.width = `${diameter}px`;
      label.textContent = name;
      label.hidden = !!quiet;
      const size = label.getBoundingClientRect();
      if (!old) sizes.observe(label, { box: "border-box" });
      let motion = old?.motion ?? still(target, time);
      // A stationary anchor can move because the viewport scrolled or reflowed.
      if (
        !old ||
        scrolled ||
        media.matches ||
        old.scale !== scale ||
        old.area.width !== area.width ||
        (pos === old.target.pos && (target.x !== old.target.x || target.y !== old.target.y))
      ) {
        motion = still(target, time);
      } else if (motion.x === old.target.x && !motion.fadingOut && motion.opacity === 1) {
        motion.time = time;
      }
      peers.set(id, {
        dot,
        trail,
        label,
        motion,
        target,
        diameter,
        scale,
        area,
        bounds: localBounds,
        width: size.width / scale,
        height: size.height / scale,
      });
    }
    for (const [id, p] of peers)
      if (!active.has(id)) {
        sizes.unobserve(p.label);
        p.dot.remove();
        peers.delete(id);
      }
    // Give each peer the same priority regardless of arrival order or x.
    ordered = [...peers.keys()].sort().map((id) => peers.get(id)!);
    tick();
  };
}
