// The notch's geometry and its idle timer (Notch.tsx draws it): no React, no DOM, so it is tested on its own.
// A notch is the frame itself rising through a .bay's edge: one outline, from the bay's edge up a concave fillet, round
// its top, down a fillet, which the bay's own border follows. At rest a small stadium with a key visual; open, the
// full content. Every measure is in px.

export type NotchEdge = "bottom" | "top";

/** rest and open: [width, height]; height is the rise over the bay's inner edge. radius: the top corners, rest and open. fillet: where it leaves the edge. */
export type NotchSize = { rest: [number, number]; open: [number, number]; radius: [number, number]; fillet: number };

/** The kit's notch (paperboat-ui#119): a 132×28 stadium at rest, at most 560×40 open. */
export const NOTCH_SIZE: NotchSize = { rest: [132, 28], open: [560, 40], radius: [14, 20], fillet: 8 };

/** How far the notch keeps from what it avoids, and from the bay's sides, past its fillets. */
export const NOTCH_CLEAR = 6;
export const NOTCH_SIDE = 12;
/** Open, it rises to its full height first, then widens (closing: narrows, then sinks): the first step's time. */
export const NOTCH_STEP_MS = 170;
/** How long it stays open once the pointer and focus have left it. */
export const NOTCH_IDLE_MS = 2500;

/** A box in the bay's own frame: x from its left, y from its top (its border box). */
export type Box = { x: number; y: number; w: number; h: number };
/** An element the notch must not cover. `yieldTo`: it may step aside while the notch is open, when there is no room. */
export type Avoided = Box & { yieldTo?: boolean };

/** One shape of the notch: x and w across the bay, h its rise. */
export type Shape = { x: number; w: number; h: number; r: number };

export type NotchGeometry = {
  /** The layer's height: the open rise and the bay's border. */
  height: number;
  rest: Shape;
  open: Shape;
  /** The step between rest and open: the rest's width at the open height. */
  tall: Shape;
  /** The indexes of the avoided elements that step aside while it is open. */
  yields: number[];
};

const overlaps = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;

/**
 * Where the notch sits in a bay `width`×`height` (its border box, `border` px). It is centred at rest. Open, it is as
 * wide as `size` allows, between the bay's sides and between the elements it avoids that reach into its band (the open
 * rise and a fillet from the edge): one left of the middle pushes it right, one right of it pushes it left. An element
 * that may yield is passed over, and steps aside when the open notch would cover it.
 */
export function notchGeometry(width: number, height: number, avoid: Avoided[] = [], size: NotchSize = NOTCH_SIZE, edge: NotchEdge = "bottom", border = 1): NotchGeometry {
  const { rest: [rw, rh], open: [ow, oh], radius: [rr, or], fillet: f } = size;
  const band = oh + f + border;
  const inBand = (a: Avoided) => (edge === "bottom" ? a.y + a.h > height - band : a.y < band);
  let lo = border + NOTCH_SIDE + f, hi = width - border - NOTCH_SIDE - f;
  for (const a of avoid) {
    if (a.yieldTo || !inBand(a)) continue;
    if (a.x + a.w / 2 < width / 2) lo = Math.max(lo, a.x + a.w + NOTCH_CLEAR + f);
    else hi = Math.min(hi, a.x - NOTCH_CLEAR - f);
  }
  const w = Math.max(0, Math.min(ow, hi - lo));
  const x = Math.min(Math.max((width - w) / 2, lo), hi - w);
  const restX = Math.min(Math.max((width - rw) / 2, lo), Math.max(lo, hi - rw));
  const yields = avoid.flatMap((a, i) => (a.yieldTo && inBand(a) && overlaps(a.x, a.x + a.w, x - f - NOTCH_CLEAR, x + w + f + NOTCH_CLEAR) ? [i] : []));
  return { height: oh + border + 1, rest: { x: restX, w: rw, h: rh, r: rr }, open: { x, w, h: oh, r: or }, tall: { x: restX, w: rw, h: oh, r: or }, yields };
}

/**
 * The outline of shape `s` in a layer `height` tall, its base the bay's edge (the bottom): from the edge, a concave
 * fillet up, the rounded top, a fillet down. `closed`: closed under the bay's border, for the fill that hides it; else
 * open, for the line that carries the border round. The same commands at every size, so CSS can morph one into another.
 */
export function notchPath(height: number, s: Shape, fillet: number, closed: boolean): string {
  const r = Math.min(s.r, s.w / 2, s.h), f = fillet;
  const yb = height - 0.5, t = yb - 0.5 - s.h, a = s.x, b = s.x + s.w;
  const n = (v: number) => +v.toFixed(2);
  const d = `M ${n(a - f)} ${n(yb)} A ${f} ${f} 0 0 0 ${n(a)} ${n(yb - f)} L ${n(a)} ${n(t + r)} A ${n(r)} ${n(r)} 0 0 1 ${n(a + r)} ${n(t)} ` +
    `L ${n(b - r)} ${n(t)} A ${n(r)} ${n(r)} 0 0 1 ${n(b)} ${n(t + r)} L ${n(b)} ${n(yb - f)} A ${f} ${f} 0 0 0 ${n(b + f)} ${n(yb)}`;
  return closed ? `${d} L ${n(b + f)} ${height + 1} L ${n(a - f)} ${height + 1} Z` : d;
}

type Clock = { set: (run: () => void, ms: number) => unknown; clear: (id: unknown) => void };
const CLOCK: Clock = { set: (run, ms) => setTimeout(run, ms), clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>) };

/**
 * The notch's idle timer: `arm` starts the wait (the pointer and focus have left); when it ends, `close` runs unless
 * `busy` (the pointer is back, focus is in it, a menu in it is open), and then it waits again. `cancel` stops it.
 */
export function notchTimer(idleMs: number, close: () => void, busy: () => boolean, clock: Clock = CLOCK) {
  let id: unknown;
  const arm = () => {
    clock.clear(id);
    id = clock.set(() => (busy() ? arm() : close()), idleMs);
  };
  return { arm, cancel: () => clock.clear(id) };
}
