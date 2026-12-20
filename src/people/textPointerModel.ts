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

// Keep a corner next to the dot, flipping at viewport edges or to avoid
// another peer. Text underneath is allowed. All units are local CSS pixels.
export function namePosition(
  dot: CursorRect,
  width: number,
  height: number,
  bounds: CursorRect,
  occupied: CursorRect[],
) {
  const x = (dot.left + dot.right) / 2;
  const y = (dot.top + dot.bottom) / 2;
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));
  const below = dot.bottom + 1;
  const above = dot.top - height - 1;
  const right = x + 2;
  const left = x - width - 2;
  const candidates = [
    [right, below],
    [left, below],
    [right, above],
    [left, above],
    [dot.right + 2, y - height / 2],
    [dot.left - width - 2, y - height / 2],
  ];
  let fallback: CursorRect | undefined;
  for (const [l, t] of candidates) {
    const left = clamp(l, bounds.left, bounds.right - width);
    const top = clamp(t, bounds.top, bounds.bottom - height);
    const right = left + width;
    const bottom = top + height;
    if (left < dot.right && right > dot.left && top < dot.bottom && bottom > dot.top) continue;
    const box = { left, top, right, bottom };
    fallback ??= box;
    if (!occupied.some((r) => left < r.right + 1 && right > r.left - 1 && top < r.bottom + 1 && bottom > r.top - 1))
      return box;
  }
  // With more peers than available sides, keep the name with its owner.
  return fallback ?? { left: right, top: below, right: right + width, bottom: below + height };
}
