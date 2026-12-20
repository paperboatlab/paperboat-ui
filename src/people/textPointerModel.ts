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
type Size = { width: number; height: number; bounds: CursorRect };
function choices(dot: CursorRect, { width, height, bounds }: Size, dots: CursorRect[]) {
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
  const clear: CursorRect[] = [];
  const tight: CursorRect[] = [];
  let fallback: CursorRect | undefined;
  for (const [l, t] of candidates) {
    const left = clamp(l, bounds.left, bounds.right - width);
    const top = clamp(t, bounds.top, bounds.bottom - height);
    const right = left + width;
    const bottom = top + height;
    if (left < dot.right && right > dot.left && top < dot.bottom && bottom > dot.top) continue;
    const box = { left, top, right, bottom };
    fallback ??= box;
    if (!dots.some((r) => overlap(box, r, 1))) clear.push(box);
    else if (!dots.some((r) => overlap(box, r, 0))) tight.push(box);
  }
  if (clear.length || tight.length) return [...clear, ...tight];
  return [fallback ?? { left: right, top: below, right: right + width, bottom: below + height }];
}

function overlap(a: CursorRect, b: CursorRect, pad = 1) {
  return a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad;
}

// Reserve all dots first. When a name is blocked, try moving just one earlier
// name to another attached corner. Never recurse or search peer permutations.
export function namePositions(dots: CursorRect[], sizes: Size[]) {
  const options = dots.map((dot, i) => choices(dot, sizes[i], dots));
  const names: CursorRect[] = [];
  for (const list of options) {
    let chosen = list.find((box) => !names.some((n) => overlap(n, box)));
    if (!chosen) {
      for (const box of list) {
        const index = names.findIndex((n) => overlap(n, box));
        if (index < 0 || names.some((n, i) => i !== index && overlap(n, box))) continue;
        const other = options[index].find(
          (alt) => !overlap(alt, box) && !names.some((n, i) => i !== index && overlap(n, alt)),
        );
        if (other) {
          names[index] = other;
          chosen = box;
          break;
        }
      }
    }
    // With more peers than available sides, preserve attachment and prefer
    // overlapping a name to covering a dot.
    names.push(chosen ?? list[0]);
  }
  return names;
}
