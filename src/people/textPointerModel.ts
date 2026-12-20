import type { CursorRect } from "../dialogs/cursorIndicatorModel.ts";

export type Target = { x: number; y: number; pos: number };
export type Motion = Target & { time: number; length: number; opacity: number; fadingOut: boolean };

export function still(target: Target, time: number): Motion {
  return { ...target, time, length: 0, opacity: 1, fadingOut: false };
}

// The only safe path through a paragraph is along one baseline. Fade between
// rows (and distant columns) instead of interpolating through other glyphs.
export function advance(m: Motion, target: Target, time: number): Motion {
  const dt = Math.max(0, time - m.time);
  const dx = target.x - m.x;
  if (m.fadingOut || m.y !== target.y || Math.abs(dx) > 160) {
    const opacity = m.opacity - dt / 70;
    if (opacity > 0) return { ...m, time, length: 0, opacity, fadingOut: true };
    return { ...still(target, time), opacity: Math.min(1, (Math.abs(opacity) * 70) / 90) };
  }
  const opacity = Math.min(1, m.opacity + dt / 90);
  const left = dx * Math.exp(-dt / 50);
  if (Math.abs(left) < 0.1) return { ...still(target, time), opacity };
  // Remaining distance divided by the time constant is instantaneous speed.
  // Limit the tail to the path actually travelled, including on reversal.
  const length =
    Math.sign(dx) * Math.min(30, Math.abs(left), Math.abs(dx - left) + Math.max(0, m.length * Math.sign(dx)));
  return { ...target, time, x: target.x - left, length, opacity, fadingOut: false };
}

type Slot = { left: number; right: number; top: number };

// For a fixed baseline the nearest free position is either beside the dot,
// at a viewport boundary, or just clear of a text fragment. Compute the
// horizontal runs once per measurement, never in the animation loop.
export function nameSlots(
  rows: CursorRect[],
  bounds: CursorRect,
  y: number,
  width: number,
  height: number,
  scale: number,
  stack = false,
) {
  const pad = 0.65 * scale;
  const tops = new Set([y - height / 2, y + 7 * scale, y - 7 * scale - height, bounds.top, bounds.bottom - height]);
  // Empty margins have no text edges to suggest another nearby position.
  if (stack) {
    const step = height + 2 * scale;
    for (let d = step; d < bounds.bottom - bounds.top; d += step) {
      tops.add(y - height / 2 - d);
      tops.add(y - height / 2 + d);
    }
  }
  const sorted = rows.slice().sort((a, b) => a.left - b.left);
  for (const r of sorted) {
    tops.add(r.bottom + pad);
    tops.add(r.top - pad - height);
  }
  const slots: Slot[] = [];
  for (const top of tops) {
    if (top < bounds.top || top + height > bounds.bottom) continue;
    let left = bounds.left;
    for (const r of sorted) {
      if (top >= r.bottom + pad || top <= r.top - pad - height || r.right <= left - pad) continue;
      const right = Math.min(bounds.right, r.left - pad);
      if (right - left >= width) slots.push({ left, right, top });
      left = Math.max(left, r.right + pad);
      if (left + width > bounds.right) break;
    }
    if (left + width <= bounds.right) slots.push({ left, right: bounds.right, top });
  }
  return slots;
}

export function namePosition(
  slots: Slot[],
  x: number,
  y: number,
  width: number,
  height: number,
  scale: number,
  occupied: CursorRect[] = [],
) {
  let best: { left: number; top: number } | undefined;
  let distance = Infinity;
  const gap = 7 * scale;
  function consider(start: number, end: number, top: number) {
    if (end - start < width) return;
    const dy = top + height / 2 - y;
    const left = Math.max(start, Math.min(x - width / 2, end - width));
    const alongside = Math.abs(dy) < height / 2 + gap;
    for (const l of alongside ? [Math.max(left, x + gap), Math.min(left, x - gap - width)] : [left]) {
      if (l < start || l + width > end) continue;
      const d = (l + width / 2 - x) ** 2 + dy ** 2;
      if (d < distance) {
        best = { left: l, top };
        distance = d;
      }
    }
  }
  // Subtract the names already placed this frame from the cached free spans.
  // Keep the search in viewport coordinates, including at fractional zoom.
  const pad = 2 * scale;
  const prior = occupied.slice().sort((a, b) => a.left - b.left);
  for (const slot of slots) {
    let left = slot.left;
    for (const r of prior) {
      if (r.left - pad >= slot.right) break;
      if (r.right + pad <= left || r.top - pad >= slot.top + height || r.bottom + pad <= slot.top) continue;
      consider(left, r.left - pad, slot.top);
      left = r.right + pad;
      if (left + width > slot.right) break;
    }
    consider(left, slot.right, slot.top);
  }
  return best;
}
