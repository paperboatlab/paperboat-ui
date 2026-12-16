// The room a plot's labels need: a y axis's width from its widest tick label, and the margin the first and last x
// labels hang over into, both measured in the labels' font. Taken at once when the labels get longer, given back only
// when they get much shorter (and at Home), so a plot's frame doesn't move with every sample of a live run.
import type uPlot from "uplot";

/** A width held between draws: `of` grows it at once and lets it shrink only by more than `slack` px. */
export type Held = { of: (need: number) => number; reset: () => void };

export function heldWidth(slack: number): Held {
  let held = 0;
  return {
    of(need) {
      if (need > held || need < held - slack) held = need;
      return held;
    },
    reset() {
      held = 0;
    },
  };
}

/** A y axis's width: three characters of its labels, and half that for the x axis's margins. */
export const Y_SLACK = 18,
  X_SLACK = 9;

/** The widest of the labels in `font` (CSS px). */
export function textWidth(ctx: CanvasRenderingContext2D, font: string, labels: readonly unknown[]): number {
  ctx.save();
  ctx.font = font;
  let w = 0;
  // a label of several lines is as wide as its widest
  for (const s of labels)
    for (const line of s == null ? [] : String(s).split("\n")) w = Math.max(w, ctx.measureText(line).width);
  ctx.restore();
  return Math.ceil(w);
}

/** A y axis's `size`: its widest label and `room` (the tick, the gap), `least` px at least. `labels` adds to what
 * uPlot writes there (the axis's unit, the lanes of a screen). */
export const yGutter =
  (held: Held, least: number, font: string, room: number, labels?: () => readonly string[]): uPlot.Axis.Size =>
  (u, values) => {
    const w = textWidth(u.ctx, font, [...(values ?? []), ...(labels?.() ?? [])]);
    return held.of(Math.max(least, w ? w + room : 0));
  };

/** What uPlot keeps of an axis and doesn't type: its labels, their places and its width. */
export type DrawnAxis = uPlot.Axis & { _values?: unknown[] | null; _splits?: number[]; _size?: number };

/** The plot's padding left or right of the x axis (the first one): room for half its first and last labels, the two
 * that can hang over, less what the y axes on that side already give, `least` px at least; and for `after`, what follows
 * the last label. */
export const xEdge =
  (held: Held, least: number, font: string, after: () => string = () => ""): uPlot.PaddingSide =>
  (u, side) => {
    const axes = (u.axes ?? []) as DrawnAxis[];
    const labels = (axes[0]?._values ?? []).filter((s) => s != null && s !== "");
    const half = textWidth(u.ctx, font, [labels[0], labels.at(-1)]) / 2;
    if (!half) return least;
    const tail = after();
    const need = held.of(Math.ceil(half) + 1 + (tail ? textWidth(u.ctx, font, [tail]) + 4 : 0));
    const beside = axes.reduce((n, a, i) => n + (i && a.show && a.side === side ? (a._size ?? 0) : 0), 0);
    return Math.max(least, need - beside);
  };
