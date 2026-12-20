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
  scale = 1,
) {
  // Keep the badge attached to the animated dot. Try nearby whitespace on
  // either side, but never send the name to a different part of the editor.
  const gap = 7 * scale;
  const right = x + gap;
  const left = x - gap - width;
  const below = y + gap;
  const above = y - gap - height;
  const fits = (l: number, t: number) =>
    l >= bounds.left && l + width <= bounds.right && t >= bounds.top && t + height <= bounds.bottom;
  for (const t of [below, y - height / 2, above]) {
    for (const l of [right, left]) {
      if (fits(l, t) && !rows.some((r) => r.left < l + width && r.right > l && r.top < t + height && r.bottom > t))
        return { left: l, top: t };
    }
  }
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));
  return {
    left: clamp(right + width <= bounds.right ? right : left, bounds.left, bounds.right - width),
    top: clamp(below + height <= bounds.bottom ? below : above, bounds.top, bounds.bottom - height),
  };
}
