// What ResultsPlot draws on uPlot's canvas: each trace's path (thinned for the screen: min and max per pixel; a
// `hold` trace as stairs, run on to the end of the run; `none` as dots; a NaN a gap), and over the traces the events
// as markers with their names, the two cursors A and B, the hover's line, and each axis's unit. uPlot gives the
// scales, the axes, the grid and the box zoom; the data it holds is only the span, so it never walks the samples.
import type uPlot from "uplot";
import type { ResultsRecord } from "../../results/resultsRead.ts";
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
};

const r = () => (typeof devicePixelRatio === "number" && devicePixelRatio) || 1;

/** A path in canvas pixels from points (NaN breaks it). `hold` draws stairs and runs the last value on to `end`'s x;
 * `dots` draws a dot at each point instead of a line. */
export function pathOf(
  u: uPlot,
  pts: { t: ArrayLike<number>; v: ArrayLike<number> },
  scale: string,
  style: { hold?: boolean; dots?: boolean; end?: number; conv?: { scale: number; offset: number } },
): Path2D {
  const p = new Path2D();
  const c = style.conv;
  let pen = false;
  let lastY = 0;
  const dot = 1.6 * r();
  for (let k = 0; k < pts.t.length; k++) {
    const v = pts.v[k];
    if (Number.isNaN(v)) {
      pen = false;
      continue;
    }
    const x = u.valToPos(pts.t[k], "x", true);
    const y = u.valToPos(c ? convert(v, c) : v, scale, true);
    if (style.dots) {
      p.moveTo(x + dot, y);
      p.arc(x, y, dot, 0, 2 * Math.PI);
    } else if (!pen) p.moveTo(x, y);
    else if (style.hold) {
      p.lineTo(x, lastY);
      p.lineTo(x, y);
    } else p.lineTo(x, y);
    pen = true;
    lastY = y;
  }
  if (style.hold && pen && style.end !== undefined && pts.t.length && pts.t[pts.t.length - 1] < style.end)
    p.lineTo(u.valToPos(style.end, "x", true), lastY);
  return p;
}

/** uPlot's paths from a Path2D we built: a stroke, nothing else. */
export const strokeOnly = (stroke: Path2D) =>
  ({ stroke, fill: null, clip: null, band: null, gaps: null, flags: 0 }) as unknown as uPlot.Series.Paths;

/** A time-mode path builder for drawn trace `i`: its samples in the visible span, thinned to the plot's width. */
export function timePaths(
  drawn: () => readonly Drawn[],
  end: () => number | undefined,
): (i: number) => uPlot.Series.PathBuilder {
  return (i) => (u) => {
    const d = drawn()[i];
    const x0 = u.scales.x.min ?? 0,
      x1 = u.scales.x.max ?? 1;
    if (!d) return strokeOnly(new Path2D());
    const pts = d.trace.minmax.thin(x0, x1, u.bbox.width / r());
    return strokeOnly(
      pathOf(u, pts, d.scale, {
        hold: d.trace.style === "hold",
        dots: d.trace.style === "none",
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

/** Each axis's unit over it (the left one right-aligned over its ticks, each right one over its own), and the x
 * axis's unit after its last tick. `size` is each y axis's width (CSS px). */
export function drawUnits(u: uPlot, axes: readonly Axis[], xUnit: string, size: number, inks: Inks) {
  const { left, top, width, height } = u.bbox;
  const k = r();
  const { ctx } = u;
  ctx.save();
  ctx.fillStyle = inks.muted;
  ctx.font = `${10 * k}px ${inks.font}`;
  ctx.textBaseline = "bottom";
  let right = 0;
  for (const a of axes) {
    if (a.lane) continue;
    if (a.side === "left") {
      ctx.textAlign = "right";
      ctx.fillText(a.unit, left - 6 * k, top - 4 * k);
    } else {
      ctx.textAlign = "left";
      ctx.fillText(a.unit, left + width + (6 + right * size) * k, top - 4 * k);
      right++;
    }
  }
  if (xUnit) {
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    // After the last tick, or against the canvas' right edge when it wouldn't fit there.
    const w = ctx.measureText(xUnit).width;
    ctx.fillText(xUnit, Math.min(left + width + 6 * k, ctx.canvas.width - w - 2 * k), top + height + 6 * k);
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
