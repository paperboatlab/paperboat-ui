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

export function namePosition(
  rows: CursorRect[],
  bounds: CursorRect,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  // Try the space beside the pointer, then the end of the line or an
  // adjacent short line. Each candidate must clear every overlapping row.
  for (const top of [y - height / 2, y + 5, y - height - 5]) {
    if (top < bounds.top || top + height > bounds.bottom) continue;
    const occupied = rows.filter((r) => r.bottom + 1 > top && r.top - 1 < top + height);
    const right = Math.max(bounds.left, ...occupied.map((r) => r.right + 5));
    const left = Math.min(bounds.right, ...occupied.map((r) => r.left - 5));
    for (const start of [Math.max(x + 10, right), right, left - width]) {
      if (
        start >= bounds.left &&
        start + width <= bounds.right &&
        (top >= y + 5 || top + height <= y - 5 || start > x + 6 || start + width < x - 6)
      )
        return { left: start, top };
    }
  }
  return null;
}
