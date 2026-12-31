// What ResultsPlot draws on uPlot's canvas: each trace's path (thinned for the screen: min and max per pixel; a
// `hold` trace as stairs, run on to the end of the run; `none` as dots; a NaN a gap), and over the traces the events
// as markers with their names, the two cursors A and B, the hover's line, each axis's unit, each lane's ticks and grid,
// and on an instrument's screen a smooth curve or a ring at each sample, and an x–y trail's newest point. uPlot gives the
// scales, the axes, the grid and the box zoom; the data it holds is only the span, so it never walks the samples.
import type uPlot from "uplot";
import type { ResultsRecord } from "../../results/resultsRead.ts";
import { laneHeight, lanePitch, laneTicks } from "../../scope/interact.ts";
import { formatNumber } from "../../values/format.ts";
import type { DrawnAxis } from "../core/gutter.ts";
import { tickLabels } from "../ticks.ts";
import type { Axis, Drawn } from "./model.ts";
import { convert } from "./units.ts";

/** The colours and the font the plot draws in, read from the tokens (again on a theme change). */
export type Inks = {
  text: string;
  muted: string;
  line: string;
  strong: string;
  ink: string;
  bg: string;
  font: string;
  /** What a data edit changed. */
  edited: string;
};

const r = () => (typeof devicePixelRatio === "number" && devicePixelRatio) || 1;

/** How a path joins its points: a line, stairs (`hold`), a dot each (`dots`), a smooth curve through them
 * (`smooth`), with a ring at each (`rings`). */
export type PathStyle = {
  hold?: boolean;
  dots?: boolean;
  smooth?: boolean;
  rings?: boolean;
  /** A dot's radius (CSS px): 1.6 a trace of samples only; less, a dot its stroke fills (a screen's points). */
  dot?: number;
  end?: number;
  conv?: { scale: number; offset: number };
};

/** A path in canvas pixels from points (NaN breaks it). `hold` draws stairs and runs the last value on to `end`'s x;
 * `dots` draws a dot at each point instead of a line; `smooth` a monotone curve through them; `rings` a ring at each
 * point besides the line. A point alone, which has no line, is a dot. */
export function pathOf(
  u: uPlot,
  pts: { t: ArrayLike<number>; v: ArrayLike<number> },
  scale: string,
  style: PathStyle,
): Path2D {
  const p = new Path2D();
  const c = style.conv;
  let pen = false;
  let lastY = 0;
  const dot = (style.dot ?? 1.6) * r();
  const ring = 2.5 * r();
  /** The run of points since the last gap, for a smooth curve. */
  let run: [number, number][] = [];
  const rings: [number, number][] = [];
  /** The first point since the last gap, and whether another was drawn elsewhere: one alone (a run's first sample, or
   * one between two gaps) has no line, and is a dot. */
  let only: [number, number] | null = null;
  let alone = true;
  const ended = () => {
    if (only && alone && !style.dots) {
      p.moveTo(only[0] + dot, only[1]);
      p.arc(only[0], only[1], dot, 0, 2 * Math.PI);
    }
    only = null;
    alone = true;
  };
  for (let k = 0; k < pts.t.length; k++) {
    const v = pts.v[k];
    const x = u.valToPos(pts.t[k], "x", true);
    const y = u.valToPos(c ? convert(v, c) : v, scale, true);
    // an infinity too: the canvas would pass over it, and the line run on across it
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      if (style.smooth) run = curve(p, run);
      ended();
      pen = false;
      continue;
    }
    if (!only) only = [x, y];
    else if (x !== only[0] || y !== only[1]) alone = false;
    if (style.rings) rings.push([x, y]);
    if (style.dots) {
      p.moveTo(x + dot, y);
      p.arc(x, y, dot, 0, 2 * Math.PI);
    } else if (style.smooth) run.push([x, y]);
    else if (!pen) p.moveTo(x, y);
    else if (style.hold) {
      p.lineTo(x, lastY);
      p.lineTo(x, y);
    } else p.lineTo(x, y);
    pen = true;
    lastY = y;
  }
  if (style.smooth) curve(p, run);
  if (style.hold && pen && style.end !== undefined && pts.t.length && pts.t[pts.t.length - 1] < style.end) {
    p.lineTo(u.valToPos(style.end, "x", true), lastY);
    alone = false;
  }
  ended();
  for (const [x, y] of rings) {
    p.moveTo(x + ring, y);
    p.arc(x, y, ring, 0, 2 * Math.PI);
  }
  return p;
}

/** A monotone cubic through points in order of x (Fritsch and Carlson: no overshoot past a sample), added to `p`;
 * returns an empty run for the next. */
function curve(p: Path2D, pts: [number, number][]): [number, number][] {
  const n = pts.length;
  if (!n) return pts;
  p.moveTo(pts[0][0], pts[0][1]);
  if (n < 3) {
    for (let i = 1; i < n; i++) p.lineTo(pts[i][0], pts[i][1]);
    return [];
  }
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    d.push(dx ? (pts[i + 1][1] - pts[i][1]) / dx : 0);
  }
  const m = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i],
      [x1, y1] = pts[i + 1];
    const h = (x1 - x0) / 3;
    p.bezierCurveTo(x0 + h, y0 + m[i] * h, x1 - h, y1 - m[i + 1] * h, x1, y1);
  }
  return [];
}

/** uPlot's paths from a Path2D we built: a stroke, nothing else. */
export const strokeOnly = (stroke: Path2D) =>
  ({ stroke, fill: null, clip: null, band: null, gaps: null, flags: 0 }) as unknown as uPlot.Series.Paths;

/** A time-mode path builder for drawn trace `i`: its samples in the visible span, thinned to the plot's width. */
export function timePaths(
  drawn: () => readonly Drawn[],
  end: () => number | undefined,
  look: { smooth?: boolean; dots?: boolean; rings?: boolean } = {},
): (i: number) => uPlot.Series.PathBuilder {
  return (i) => (u) => {
    const d = drawn()[i];
    const x0 = u.scales.x.min ?? 0,
      x1 = u.scales.x.max ?? 1;
    if (!d) return strokeOnly(new Path2D());
    const pts = d.trace.minmax.thin(x0, x1, u.bbox.width / r());
    return strokeOnly(
      pathOf(u, pts, d.scale, {
        hold: d.trace.style === "hold" && !look.dots,
        dots: d.trace.style === "none" || look.dots,
        dot: look.dots ? 1 : undefined,
        smooth: look.smooth && d.trace.style === "linear",
        rings: look.rings,
        end: end(),
        conv: d.conv,
      }),
    );
  };
}

/** The events in the span as dotted lines across the plot, each named at its top (a name only where it has room:
 * an event too near the last named one keeps its line). */
export function drawEvents(u: uPlot, events: readonly ResultsRecord[], inks: Inks) {
  const { left, top, width, height } = u.bbox;
  const x0 = u.scales.x.min ?? 0,
    x1 = u.scales.x.max ?? 1;
  const k = r();
  const { ctx } = u;
  ctx.save();
  ctx.strokeStyle = inks.strong;
  ctx.lineWidth = k;
  ctx.setLineDash([2 * k, 3 * k]);
  ctx.fillStyle = inks.muted;
  ctx.font = `${10 * k}px ${inks.font}`;
  ctx.textBaseline = "top";
  let named = Number.NEGATIVE_INFINITY;
  for (const e of events) {
    const t = e.t;
    if (typeof t !== "number" || t < x0 || t > x1) continue;
    const x = Math.round(u.valToPos(t, "x", true)) + 0.5;
    if (x < left || x > left + width) continue;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, top + height);
    ctx.stroke();
    const name = eventName(e);
    if (name && x - named > 64 * k) {
      ctx.fillText(name, x + 4 * k, top + 3 * k);
      named = x;
    }
  }
  ctx.restore();
}

/** The time ranges data edits changed, shaded behind the traces between dashed edges; one of a single time is as
 * wide as a line. Answers how many are in the span. */
export function drawEdited(u: uPlot, spans: readonly (readonly [number, number])[], inks: Inks): number {
  const { left, top, width, height } = u.bbox;
  const x0 = u.scales.x.min ?? 0,
    x1 = u.scales.x.max ?? 1;
  const k = r();
  const { ctx } = u;
  let drawn = 0;
  ctx.save();
  ctx.fillStyle = inks.edited;
  ctx.strokeStyle = inks.edited;
  ctx.lineWidth = k;
  ctx.setLineDash([3 * k, 3 * k]);
  for (const [from, to] of spans) {
    if (!(to >= x0 && from <= x1)) continue;
    const a = Math.max(left, Math.round(u.valToPos(Math.max(from, x0), "x", true)));
    const b = Math.min(left + width, Math.round(u.valToPos(Math.min(to, x1), "x", true)));
    const wide = Math.max(b - a, 2 * k);
    ctx.globalAlpha = 0.14;
    ctx.fillRect(a, top, wide, height);
    ctx.globalAlpha = 1;
    for (const x of [a, a + wide]) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, top);
      ctx.lineTo(x + 0.5, top + height);
      ctx.stroke();
    }
    drawn++;
  }
  ctx.restore();
  return drawn;
}

/** What an event's marker says: its name, and its value when it has one (a mode's new mode). */
export const eventName = (e: ResultsRecord) => [e.name, e.value].filter((s) => typeof s === "string" && s).join(" ");

/** Cursors A and B: lines in ink across the plot, A's letter left of its line and B's right, at the bottom. */
export function drawCursors(u: uPlot, cursors: readonly [number, number], inks: Inks) {
  const { left, top, width, height } = u.bbox;
  const k = r();
  const { ctx } = u;
  ctx.save();
  ctx.strokeStyle = inks.ink;
  ctx.fillStyle = inks.text;
  ctx.lineWidth = k;
  ctx.font = `${10 * k}px ${inks.font}`;
  ctx.textBaseline = "bottom";
  cursors.forEach((t, i) => {
    const x = Math.round(u.valToPos(t, "x", true)) + 0.5;
    if (x < left || x > left + width) return;
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, top + height);
    ctx.stroke();
    ctx.textAlign = i ? "left" : "right";
    ctx.fillText(i ? "B" : "A", x + (i ? 3 : -3) * k, top + height - 3 * k);
  });
  ctx.restore();
}

/** The hover's line: a faint dashed line across the plot at `x`. */
export function drawHoverLine(u: uPlot, x: number, inks: Inks) {
  const { left, top, width, height } = u.bbox;
  const px = Math.round(u.valToPos(x, "x", true)) + 0.5;
  if (px < left || px > left + width) return;
  const k = r();
  const { ctx } = u;
  ctx.save();
  ctx.strokeStyle = inks.strong;
  ctx.lineWidth = k;
  ctx.setLineDash([3 * k, 3 * k]);
  ctx.beginPath();
  ctx.moveTo(px, top);
  ctx.lineTo(px, top + height);
  ctx.stroke();
  ctx.restore();
}

/** Each axis's unit over it (the left one right-aligned over its ticks, each right one over its own), and `xTitle`,
 * the x axis's unit or name, after its last tick's label. `axes` are uPlot's y axes, in its order. */
export function drawUnits(u: uPlot, axes: readonly Axis[], xTitle: string, inks: Inks) {
  const { left, top, width, height } = u.bbox;
  const k = r();
  const { ctx } = u;
  ctx.save();
  ctx.fillStyle = inks.muted;
  ctx.font = `${10 * k}px ${inks.font}`;
  ctx.textBaseline = "bottom";
  const drawn = u.axes as DrawnAxis[];
  let right = 0;
  for (const [i, a] of axes.entries()) {
    if (a.lane) continue;
    if (a.side === "left") {
      ctx.textAlign = "right";
      ctx.fillText(a.unit, left - 6 * k, top - 4 * k);
    } else {
      ctx.textAlign = "left";
      ctx.fillText(a.unit, left + width + (6 + right) * k, top - 4 * k);
      right += drawn[i + 1]?._size ?? 0;
    }
  }
  if (xTitle) {
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    // After the last tick's label, or against the canvas' right edge when it wouldn't fit there.
    const w = ctx.measureText(xTitle).width;
    let after = left + width + 6 * k;
    const x = drawn[0];
    for (const [i, v] of (x?._values ?? []).entries())
      if (v != null && v !== "")
        after = Math.max(after, u.valToPos(x._splits![i], "x", true) + ctx.measureText(String(v)).width / 2 + 4 * k);
    // the canvas's width as it is drawn on: a zoomed page's canvas has other pixels than that
    const sheet = ctx.canvas.width / ctx.getTransform().a;
    ctx.fillText(xTitle, Math.min(after, sheet - w - 2 * k), top + height + 6 * k);
  }
  ctx.restore();
}

/** A live plot's trigger: its level as a dashed line across the plot in the source's colour, with a handle at the
 * right edge (T) to drag it, and a mark at the top where it last fired. */
export function drawTrigger(
  u: uPlot,
  t: { level: number; scale: string; at: number | null; colour: string },
  inks: Inks,
) {
  const { left, top, width, height } = u.bbox;
  const k = r();
  const { ctx } = u;
  ctx.save();
  ctx.font = `${10 * k}px ${inks.font}`;
  const y = Math.round(u.valToPos(t.level, t.scale, true)) + 0.5;
  if (y >= top && y <= top + height) {
    ctx.strokeStyle = t.colour;
    ctx.lineWidth = k;
    ctx.setLineDash([4 * k, 4 * k]);
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + width, y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.fillStyle = t.colour;
    ctx.beginPath();
    ctx.moveTo(left + width - 14 * k, y);
    ctx.lineTo(left + width - 8 * k, y - 6 * k);
    ctx.lineTo(left + width, y - 6 * k);
    ctx.lineTo(left + width, y + 6 * k);
    ctx.lineTo(left + width - 8 * k, y + 6 * k);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = inks.bg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("T", left + width - 5 * k, y + 0.5 * k);
  }
  if (t.at !== null) {
    const x = u.valToPos(t.at, "x", true);
    if (x >= left && x <= left + width) {
      ctx.fillStyle = t.colour;
      ctx.beginPath();
      ctx.moveTo(x - 5 * k, top);
      ctx.lineTo(x + 5 * k, top);
      ctx.lineTo(x, top + 7 * k);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

/** A lane's ticks and what is written at them. */
export function laneLabels(lo: number, hi: number): { ticks: number[]; labels: string[] } {
  const ticks = laneTicks(lo, hi);
  return { ticks, labels: tickLabels(ticks, (v, more) => formatNumber(v, 4 + more)) };
}

/** Whether `n` lanes in a plot `height` px high have room for their units: a row of text of `size` px each. */
export const unitsApart = (height: number, n: number, size: number) => lanePitch(height, n) >= size;

/** Whether they are too low to have the unit over their data: their upper half holds no row of text clear of a tick in
 * the middle. */
export const lanesTight = (height: number, n: number, size: number) => laneHeight(height, n) < 2 * (size + 2);

/** The one tick a lane too low for all of them keeps: its zero, else its middle one. */
export const oneTick = (ticks: readonly number[]) =>
  ticks.includes(0) ? ticks.indexOf(0) : Math.floor((ticks.length - 1) / 2);

/**
 * Which of its ticks each lane writes, where `ys[k]` are lane k's ticks' places down the canvas: all of them; where two
 * of those would touch (be closer than `need`), each lane's zero or else its middle one; where those would, or one
 * leaves no room for what stands beside it (`room`), none.
 */
export function laneShown(
  ticks: readonly number[][],
  ys: readonly number[][],
  need: number,
  room: (pick: number[][]) => boolean = () => true,
): number[][] {
  const apart = (pick: number[][]) =>
    pick
      .flatMap((of, k) => of.map((i) => ys[k][i]))
      .sort((a, b) => a - b)
      .every((y, i, all) => !i || y - all[i - 1] >= need);
  const all = ticks.map((t) => t.map((_, i) => i));
  if (apart(all)) return all;
  const one = ticks.map((t) => (t.length ? [oneTick(t)] : []));
  return apart(one) && room(one) ? one : ticks.map(() => []);
}

/** Each lane's grid lines and tick labels, and its unit (lanes have no axis of their own). A lane too low for its
 * labels writes fewer (`laneShown`). The unit stands at the lane's top left; where the lane is too low to have it over
 * its data, left of the lane, beside the tick. No unit is written where two units would touch. `bands` are the lanes'
 * data ranges, lane k on scale `y` (the first) or `y{k+1}`; `grid` dashed on a screen. */
export function drawLanes(
  u: uPlot,
  units: readonly string[],
  bands: readonly [number, number][],
  dim: string,
  grid: { stroke: string; dash?: boolean } | null,
  font: string,
) {
  const { ctx } = u;
  const { left, width } = u.bbox;
  const k = r();
  ctx.save();
  ctx.font = font.replace(/^(\d+)px/, (_, n) => `${Number(n) * k}px`);
  const lanes = units.slice(0, bands.length).map((unit, lane) => {
    const scale = lane ? `y${lane + 1}` : "y";
    const [lo, hi] = bands[lane];
    const { ticks, labels } = laneLabels(lo, hi);
    const at = (v: number) => Math.round(u.valToPos(v, scale, true)) + 0.5;
    return { unit, ticks, labels, ys: ticks.map(at), top: u.valToPos(hi, scale, true), middle: at((lo + hi) / 2) };
  });
  const size = Number(/(\d+)px/.exec(font)?.[1] ?? 10);
  // numbers are lower than their font: two closer than this touch
  const need = (size - 1) * k;
  const named = unitsApart(u.bbox.height / k, lanes.length, size);
  const tight = lanesTight(u.bbox.height / k, lanes.length, size);
  // where a unit ends left of the plot, beside its lane's tick `i`, and whether it then stays on the canvas
  const end = (l: (typeof lanes)[number], i: number | undefined) =>
    left - 6 * k - (i === undefined ? 0 : ctx.measureText(l.labels[i]).width + 5 * k);
  const fits = (l: (typeof lanes)[number], i: number | undefined) => end(l, i) - ctx.measureText(l.unit).width >= 0;
  const shown = laneShown(
    lanes.map((l) => l.ticks),
    lanes.map((l) => l.ys),
    need,
    (pick) => !named || !tight || pick.every((of, j) => fits(lanes[j], of[0])),
  );
  const thinned = shown.some((of, j) => of.length < lanes[j].ticks.length);
  const beside = tight && thinned && lanes.every((l, j) => fits(l, shown[j][0]));
  ctx.fillStyle = dim;
  lanes.forEach((l, lane) => {
    for (const i of shown[lane]) {
      const y = l.ys[i];
      if (grid) {
        ctx.strokeStyle = grid.stroke;
        ctx.lineWidth = k;
        ctx.setLineDash(grid.dash === false ? [] : [2 * k, 4 * k]);
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(left + width, y);
        ctx.stroke();
      }
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(l.labels[i], left - 6 * k, y);
    }
    if (!l.unit || !named) return;
    if (beside) {
      const i = shown[lane][0];
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(l.unit, end(l, i), i === undefined ? l.middle : l.ys[i]);
    } else {
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(l.unit, left + 4 * k, l.top + 2 * k);
    }
  });
  ctx.restore();
}

/** Each x–y trail's newest point, a dot in its colour. */
export function drawNewest(u: uPlot, points: readonly { x: number; y: number; scale: string; colour: string }[]) {
  const k = r();
  const { ctx } = u;
  ctx.save();
  for (const pt of points) {
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
    ctx.fillStyle = pt.colour;
    ctx.beginPath();
    ctx.arc(u.valToPos(pt.x, "x", true), u.valToPos(pt.y, pt.scale, true), 3.5 * k, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.restore();
}
