import type { CursorRect } from "../dialogs/cursorIndicatorModel.ts";
import { advance, type Motion, namePosition, nameSlots, still, type Target } from "./textPointerModel.ts";

export type TextPointer = {
  id: string;
  name: string;
  color: string;
  pos: number;
  edge: { left: number; top: number; bottom: number };
};

// The editor roots lay out blocks in document order. Skip offscreen blocks,
// then measure text runs rather than the boxes of whole wrapped paragraphs.
// Fall back to the margin for unusually fragmented syntax highlighting.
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
  return { rows, complete: visit(content, first) };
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
  const link = document.createElement("span");
  link.className = "pb-pointer-link";
  dot.append(link);
  return { dot, trail, label, link };
}

type NameLayout = {
  slots: ReturnType<typeof nameSlots>;
  size: DOMRect;
  upright: boolean;
};

type Pointer = ReturnType<typeof marker> & {
  motion: Motion;
  target: Target;
  scale: number;
  diameter: number;
  area: DOMRect;
  layouts: NameLayout[];
};

function paint(p: Pointer, occupied: CursorRect[]) {
  const { dot, trail, label, motion: m, diameter } = p;
  dot.style.transform = `translate(${m.x - diameter / 2}px,${m.y}px)`;
  dot.style.opacity = String(m.opacity);
  const { area, layouts, scale, link } = p;
  const x = area.left + m.x * scale;
  const y = area.top + (m.y + diameter / 2) * scale;
  // A free line end may already belong to an earlier peer this frame.
  // Try the premeasured margins before suppressing the name.
  let placed = false;
  for (const { slots, size, upright } of layouts) {
    if (m.fadingOut) break;
    const place = namePosition(slots, x, y, size.width, size.height, scale, occupied);
    if (!place) continue;
    placed = true;
    label.classList.toggle("upright", upright);
    occupied.push({ ...place, right: place.left + size.width, bottom: place.top + size.height });
    label.style.transform = `translate(${(place.left - area.left) / scale}px,${(place.top - area.top) / scale}px)`;
    label.style.opacity = String(m.opacity);
    const dx = Math.max(place.left - x, Math.min(0, place.left + size.width - x));
    const dy = Math.max(place.top - y, Math.min(0, place.top + size.height - y));
    const distance = Math.hypot(dx, dy) / scale;
    link.hidden = distance <= 10;
    link.style.width = `${distance}px`;
    link.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
    break;
  }
  label.hidden = !placed;
  if (!placed) link.hidden = true;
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
  function measureName(
    label: HTMLElement,
    local: CursorRect,
    rows: CursorRect[],
    complete: boolean,
    x: number,
    y: number,
    scale: number,
    area: CursorRect,
    clip: CursorRect,
    multiple: boolean,
  ) {
    label.hidden = false;
    label.classList.remove("upright");
    const size = label.getBoundingClientRect();
    const slots = complete ? nameSlots(rows, local, y, size.width, size.height, scale) : [];
    const layouts: NameLayout[] = [{ slots, size, upright: false }];
    if (multiple || !namePosition(slots, x, y, size.width, size.height, scale)) {
      // Dense prose can use the padding immediately outside the clipping
      // layer. In code measure the spare space beside the line numbers.
      const margin = options.gutter
        ? { ...local, left: area.left, right: local.left }
        : { ...local, left: clip.left + 2 * scale, right: clip.right - 2 * scale };
      const blocked: CursorRect[] = [local];
      if (options.gutter) {
        for (const child of viewport.children) {
          if (blocked.length > 384) return layouts;
          if (
            !(child instanceof HTMLElement) ||
            child === content ||
            child.getBoundingClientRect().right > margin.right + 1
          )
            continue;
          const marks = nearby(child, local.top, local.bottom);
          blocked.push(...(marks.complete ? marks.rows : [child.getBoundingClientRect()]));
        }
      } else {
        layer.parentElement?.append(label);
      }
      const spaces = nameSlots(blocked, margin, y, size.width, size.height, scale, true);
      if (spaces.length) layouts.push({ slots: spaces, size, upright: false });
      if (multiple || !spaces.length) {
        label.classList.add("upright");
        const vertical = label.getBoundingClientRect();
        const narrow = nameSlots(blocked, margin, y, vertical.width, vertical.height, scale, true);
        if (narrow.length) layouts.push({ slots: narrow, size: vertical, upright: true });
      }
    }
    return layouts;
  }

  function tick() {
    frame = 0;
    const time = performance.now();
    const occupied: CursorRect[] = [];
    for (const p of ordered) {
      p.motion = media.matches ? still(p.target, time) : advance(p.motion, p.target, time);
      paint(p, occupied);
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
    const measuredRows = new Map<number, ReturnType<typeof nearby>>();
    for (const { id, name, color, pos, edge } of points) {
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
      const local = {
        ...bounds,
        top: Math.max(bounds.top, mid - 200 * scale),
        bottom: Math.min(bounds.bottom, mid + 200 * scale),
      };
      const { rows, complete } =
        measuredRows.get(mid) ??
        nearby(content, local.top - 2 * scale, local.bottom + 2 * scale, (edge.bottom - edge.top) * 1.5);
      measuredRows.set(mid, { rows, complete });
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
      const { dot, trail, label, link } = old ?? marker();
      active.add(id);
      layer.append(dot, label);
      dot.dataset.name = name;
      dot.style.color = label.style.color = color;
      dot.style.height = dot.style.width = `${diameter}px`;
      label.textContent = name;
      const layouts = measureName(
        label,
        local,
        rows,
        complete,
        edge.left,
        bottom + (diameter * scale) / 2,
        scale,
        area,
        clip,
        points.length > 1,
      );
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
      peers.set(id, { dot, trail, label, motion, target, diameter, scale, area, layouts, link });
    }
    for (const [id, p] of peers)
      if (!active.has(id)) {
        p.dot.remove();
        p.label.remove();
        peers.delete(id);
      }
    // Give each peer the same priority regardless of arrival order or x.
    ordered = [...peers.keys()].sort().map((id) => peers.get(id)!);
    tick();
  };
}
