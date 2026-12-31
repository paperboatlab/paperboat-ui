// The plot as a picture (Results format, stage 8): `resultsSvg` draws a results file's view as an SVG with no DOM, in
// Node as in a page: the static form (Malachite's reader) and the plot's ⋯ › Export › Picture, whose PNG is this SVG
// drawn onto a canvas. One drawing, `figureSvg`, from a `SvgFigure`: the x axis, an axis per unit (the first on the
// left, the others on the right) or a lane per unit, the traces (stairs for `hold`, a gap at NaN, a compared file
// dashed), the events as dotted lines, the legend under it in as many rows as its names need. `drawnFigure` makes the
// figure of what a ResultsPlot draws (its traces, axes, mode and ranges), so the plot and the static form are drawn by
// the same code; `resultsFigure` makes a results file's, for a caller that draws it its own way.
import type { TomlTable } from "../pbr/manifest.ts";
import {
  axisName,
  axisUnits,
  type Axis,
  type Drawn,
  drawnOf,
  fftData,
  type PlotLayout,
  type PlotMode,
  type Range,
  scaleExtent,
  viewFrom,
  xyData,
  xyPairs,
} from "../plot/resultsplot/model.ts";
import { type ResultsInput, type Trace, TraceSource, timeSpan } from "../plot/resultsplot/traces.ts";
import { niceTicks, spacedTicks, tickLabels, tickText } from "../plot/ticks.ts";
import { drawableX } from "../scope/interact.ts";
import type { ResultsRecord } from "./resultsRead.ts";

/** The colours a picture is drawn in: the kit's tokens (src/tokens.css) as values, since an SVG file stands alone. */
export type SvgInks = {
  paper: string;
  ink: string;
  muted: string;
  grid: string;
  strong: string;
  series: readonly string[];
  font: string;
};

const FONT = "'IBM Plex Mono', ui-monospace, monospace";
/** The tokens' values in each theme (--surface-paper, --paper-ink, --paper-grid, --text-muted, --line-strong,
 * --series-1…6). */
export const SVG_INKS: Record<"light" | "dark", SvgInks> = {
  light: {
    paper: "#ffffff",
    ink: "#262626",
    muted: "#55554f",
    grid: "#e5e5e5",
    strong: "#9d9d97",
    series: ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#6250d6"],
    font: FONT,
  },
  dark: {
    paper: "#1f1f21",
    ink: "#e5e7eb",
    muted: "#a3a39d",
    grid: "rgb(255 255 255 / 0.14)",
    strong: "#4a4a4a",
    series: ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#9085e9"],
    font: FONT,
  },
};

/** A line to draw: its points, its y axis (an index into the figure's axes), its colour slot and dash. */
export type SvgSeries = {
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  axis: number;
  slot: number;
  dash: readonly number[];
  /** Stairs: each value held to the next point, and the last to `until` (a `hold` signal to the run's end). */
  stairs?: boolean;
  until?: number;
};

/** A y axis: its unit, its side (axes) or lane (lanes, top first), its range; `title`, where lanes have names, is
 * written over its lane. */
export type SvgAxis = { unit: string; side: "left" | "right"; lane: number; range: Range; title?: string };

/** What a picture shows. */
export type SvgFigure = {
  title?: string;
  x: { label: string; range: Range };
  axes: SvgAxis[];
  series: SvgSeries[];
  events?: { t: number; name: string }[];
  /** The names under the plot; a caller that shows them as its own text takes them and draws with `[]`. */
  legend: { label: string; unit: string; slot: number; dash: readonly number[] }[];
  /** The grid: lines both ways (default), across from the y axis' numbers alone (`"y"`, as ResultsPlot has them), or
   *  none. */
  grid?: boolean | "y";
  /** `false`: open axes, as the live plots have them: no frame round the plot, each unit over its numbers, the
   *  numbers muted whatever their lines' colours, and their column no wider than they take. */
  frame?: boolean;
  /** The length of a mark at each number, outside the plot, as Plot2D has them; none by default. */
  ticks?: number;
  /** The numbers' size (10 by default), the lines' width (1.5) and about how many numbers a y axis has (one every
   *  40 px): Plot2D draws 11 px, 2 px and 8. */
  text?: number;
  stroke?: number;
  count?: number;
};

export type SvgSize = { width?: number; height?: number; inks?: SvgInks };

/** A y axis's width, and its x margin, at least; wider where the labels need it. */
const AXIS_W = 52;
/** The same with open axes, where no unit stands beside the numbers. */
const OPEN_W = 38;
/** A character of a tick label: 10 px of the monospaced face, with no DOM to measure it. */
const CHAR_W = 6;
const LEGEND_H = 22;
/** Each row of names after the first. */
const LEGEND_ROW = 16;
const X_AXIS_H = 34;
const LANE_GAP = 8;
/** The row over each lane where lanes have titles. */
const LANE_HEAD = 16;

/** A number for an attribute, short and the same on every machine. */
const n = (x: number) => String(Math.round(x * 10) / 10);
const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const colour = (inks: SvgInks, slot: number) => inks.series[slot % inks.series.length];
const dashAttr = (dash: readonly number[]) => (dash.length ? ` stroke-dasharray="${dash.join(" ")}"` : "");

/** The figure as a standalone SVG: `width` by `height` CSS pixels (720 by 360 by default), in `inks` (light). Names
 * that need more than one row make it higher than `height`, a row at a time, so that the plot keeps its size. */
export function figureSvg(fig: SvgFigure, size: SvgSize = {}): string {
  const W = size.width ?? 720,
    H = size.height ?? 360,
    inks = size.inks ?? SVG_INKS.light;
  const open = fig.frame === false;
  const top = fig.title ? 28 : open && fig.axes.some((a) => a.unit) ? 18 : 10;
  const bottom = H - X_AXIS_H - (fig.legend.length ? LEGEND_H : 0);
  const lanes = Math.max(1, ...fig.axes.map((a) => a.lane + 1));
  const head = fig.axes.some((a) => a.title) ? LANE_HEAD : 0;
  const laneH = (bottom - top - LANE_GAP * (lanes - 1) - head * lanes) / lanes;
  const laneTop = (k: number) => top + head + k * (laneH + LANE_GAP + head);
  // Each y axis's ticks, and the width that holds their labels beside the unit.
  const count = fig.count ?? Math.max(2, Math.round(laneH / 40));
  const text = fig.text ?? 10,
    char = (CHAR_W * text) / 10;
  const yTicks = fig.axes.map((a) => niceTicks(a.range[0], a.range[1], count));
  const yLabels = yTicks.map((ticks) => tickLabels(ticks, tickText));
  const least = open ? OPEN_W : AXIS_W;
  const widths = yLabels.map((labels, i) =>
    Math.max(least, widest(labels, char) + (open ? 14 : 20), open ? fig.axes[i].unit.length * char + 8 : 0),
  );
  const sum = (side: SvgAxis["side"]) => fig.axes.reduce((w, a, i) => (a.side === side ? w + widths[i] : w), 0);
  const left = Math.max(least, ...fig.axes.map((a, i) => (a.side === "left" ? widths[i] : 0)));
  const [x0, x1] = fig.x.range;
  // The x ticks, then room for half of the last one's label past the plot.
  const beside = Math.max(12, sum("right"));
  const room = W - beside - left;
  const xTicks = spacedTicks(x0, x1, Math.max(3, Math.round(room / 90)), room, tickText);
  const xLabels = tickLabels(xTicks, tickText);
  const box = { left, top, right: W - Math.max(beside, Math.ceil(widest(xLabels, char) / 2) + 2), bottom };
  const names = legendPlaces(fig.legend, box.left, W);
  const high = H + (names.at(-1)?.row ?? 0) * LEGEND_ROW;
  const X = (x: number) => box.left + ((x - x0) / (x1 - x0 || 1)) * (box.right - box.left);
  const Y = (a: SvgAxis) => {
    const [lo, hi] = a.range,
      t = laneTop(a.lane);
    return (y: number) => t + laneH - ((y - lo) / (hi - lo || 1)) * laneH;
  };
  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${high}" viewBox="0 0 ${W} ${high}" font-family="${esc(inks.font)}" font-size="${text}">`,
    `<rect width="${W}" height="${high}" fill="${inks.paper}"/>`,
  );
  if (fig.title) out.push(`<text x="${box.left}" y="18" font-size="12" fill="${inks.ink}">${esc(fig.title)}</text>`);
  out.push("<defs>");
  for (let k = 0; k < lanes; k++)
    out.push(
      `<clipPath id="lane${k}"><rect x="${n(box.left)}" y="${n(laneTop(k))}" width="${n(box.right - box.left)}" height="${n(laneH)}"/></clipPath>`,
    );
  out.push("</defs>");

  // The grid and the axes.
  const mark = fig.ticks ?? 0,
    drop = Math.min(mark, 4); // the x axis' words stand clear of its marks
  const tick = (x1: number, y1: number, x2: number, y2: number) =>
    `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${inks.strong}" stroke-width="1"/>`;
  for (let k = 0; k < lanes; k++) {
    const t = laneTop(k);
    if (fig.grid !== false && fig.grid !== "y")
      for (const x of xTicks)
        out.push(
          `<line x1="${n(X(x))}" y1="${n(t)}" x2="${n(X(x))}" y2="${n(t + laneH)}" stroke="${inks.grid}" stroke-width="1"/>`,
        );
    if (fig.frame !== false)
      out.push(
        `<rect x="${n(box.left)}" y="${n(t)}" width="${n(box.right - box.left)}" height="${n(laneH)}" fill="none" stroke="${inks.strong}" stroke-width="1"/>`,
      );
  }
  if (mark) for (const x of xTicks) out.push(tick(X(x), box.bottom, X(x), box.bottom + mark));
  for (const [i, x] of xTicks.entries())
    out.push(
      `<text x="${n(X(x))}" y="${n(box.bottom + 14 + drop)}" text-anchor="middle" fill="${inks.muted}">${esc(xLabels[i])}</text>`,
    );
  out.push(
    `<text x="${n((box.left + box.right) / 2)}" y="${n(box.bottom + 28 + drop)}" text-anchor="middle" fill="${inks.ink}">${esc(fig.x.label)}</text>`,
  );
  for (const a of fig.axes)
    if (a.title)
      out.push(`<text x="${n(box.left)}" y="${n(laneTop(a.lane) - 5)}" fill="${inks.ink}">${esc(a.title)}</text>`);
  let right = 0;
  fig.axes.forEach((a, i) => {
    const y = Y(a);
    const t = laneTop(a.lane);
    const ticks = yTicks[i];
    const left = a.side === "left";
    const edge = left ? box.left : box.right + right;
    if (!left) right += widths[i];
    const ink = !open && fig.axes.length > 1 && lanes === 1 ? axisInk(fig, i, inks) : inks.muted;
    for (const [k, v] of ticks.entries()) {
      const py = y(v);
      if (fig.grid !== false && (left || lanes > 1) && i === fig.axes.findIndex((b) => b.lane === a.lane))
        out.push(
          `<line x1="${n(box.left)}" y1="${n(py)}" x2="${n(box.right)}" y2="${n(py)}" stroke="${inks.grid}" stroke-width="1"/>`,
        );
      if (mark) out.push(tick(edge, py, left ? edge - mark : edge + mark, py));
      out.push(
        `<text x="${n(left ? edge - 4 - mark : edge + 4 + mark)}" y="${n(py + 3)}" text-anchor="${left ? "end" : "start"}" fill="${ink}">${esc(yLabels[i][k])}</text>`,
      );
    }
    if (a.unit && open)
      out.push(
        `<text x="${n(left ? edge - 4 - mark : edge + 4 + mark)}" y="${n(t - 6)}" text-anchor="${left ? "end" : "start"}" fill="${ink}">${esc(a.unit)}</text>`,
      );
    else if (a.unit) {
      const ux = left ? edge - box.left + 8 : edge + widths[i] - 6;
      const uy = t + laneH / 2;
      out.push(
        `<text x="${n(ux)}" y="${n(uy)}" text-anchor="middle" transform="rotate(-90 ${n(ux)} ${n(uy)})" fill="${ink}">${esc(a.unit)}</text>`,
      );
    }
  });

  // The events, then the traces, each in its lane.
  const named: number[] = [];
  for (const e of fig.events ?? []) {
    if (!(e.t >= x0 && e.t <= x1)) continue;
    const px = X(e.t);
    out.push(
      `<line x1="${n(px)}" y1="${n(box.top)}" x2="${n(px)}" y2="${n(box.bottom)}" stroke="${inks.strong}" stroke-width="1" stroke-dasharray="2 3"/>`,
    );
    if (e.name && named.every((p) => Math.abs(px - p) > 64)) {
      // At the right edge, the name goes left of its line.
      const end = px + 4 + e.name.length * 6.2 > box.right;
      out.push(
        `<text x="${n(end ? px - 4 : px + 4)}" y="${n(box.top + 11)}"${end ? ' text-anchor="end"' : ""} fill="${inks.muted}">${esc(e.name)}</text>`,
      );
      named.push(px);
    }
  }
  for (const s of fig.series) {
    const a = fig.axes[s.axis];
    if (!a) continue;
    const { d, dots } = pathOf(s, X, Y(a));
    for (const [x, y] of dots)
      out.push(
        `<circle cx="${n(x)}" cy="${n(y)}" r="1.6" fill="${colour(inks, s.slot)}" clip-path="url(#lane${a.lane})"/>`,
      );
    if (d)
      out.push(
        `<path d="${d}" fill="none" stroke="${colour(inks, s.slot)}" stroke-width="${fig.stroke ?? 1.5}" stroke-linejoin="round"${dashAttr(s.dash)} clip-path="url(#lane${a.lane})"/>`,
      );
  }

  // The legend: a swatch, the label and the unit each.
  for (const l of names) {
    const ly = H - 8 + l.row * LEGEND_ROW;
    out.push(
      `<line x1="${n(l.x)}" y1="${n(ly - 3)}" x2="${n(l.x + 14)}" y2="${n(ly - 3)}" stroke="${colour(inks, l.slot)}" stroke-width="2"${dashAttr(l.dash)}/>`,
      `<text x="${n(l.x + 18)}" y="${n(ly)}" fill="${inks.ink}">${esc(l.text)}</text>`,
    );
  }
  out.push("</svg>");
  return `${out.join("\n")}\n`;
}

/** Where each name stands: from `left` on, in the next row when it would run past the picture's `width`; a name too
 * long for that starts further left. */
function legendPlaces(legend: SvgFigure["legend"], left: number, width: number) {
  let x = left,
    row = 0;
  return legend.map((l) => {
    const text = l.unit ? `${l.label} · ${l.unit}` : l.label;
    const wide = 18 + text.length * 6.2;
    if (x > left && x + wide > width - 4) {
      x = left;
      row++;
    }
    const at = { ...l, text, row, x: Math.max(4, Math.min(x, width - 4 - wide)) };
    x += wide + 14;
    return at;
  });
}

/** The widest of the labels. */
const widest = (labels: readonly string[], char: number) => labels.reduce((w, s) => Math.max(w, s.length * char), 0);

/** An axis's ink when several share the plot: its first trace's colour, as the plot's axes are. */
function axisInk(fig: SvgFigure, axis: number, inks: SvgInks): string {
  const s = fig.series.find((x) => x.axis === axis);
  return s ? colour(inks, s.slot) : inks.muted;
}

/** A series as path data, a NaN (or a point off a finite scale) breaking the line and stairs holding each value; and
 * the points that stand alone (a run's first sample, or one between two gaps), which make no line and are dots. */
function pathOf(s: SvgSeries, X: (x: number) => number, Y: (y: number) => number) {
  const parts: string[] = [];
  const dots: [number, number][] = [];
  let pen = false;
  let lastY = 0;
  /** The run since the last gap: where it begins in `parts`, its first point, and whether it left that. */
  let from = 0;
  let only: [number, number] = [0, 0];
  let alone = true;
  const ended = () => {
    if (pen && alone) {
      parts.length = from;
      dots.push(only);
    }
    pen = false;
  };
  for (let i = 0; i < s.x.length; i++) {
    const x = s.x[i],
      y = s.y[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      if (pen && s.stairs && Number.isFinite(X(x))) {
        parts.push(`H${n(X(x))}`);
        alone &&= X(x) === only[0];
      }
      ended();
      continue;
    }
    const px = X(x),
      py = Y(y);
    if (!pen) {
      from = parts.length;
      only = [px, py];
      alone = true;
      parts.push(`M${n(px)} ${n(py)}`);
    } else {
      parts.push(s.stairs ? `H${n(px)}V${n(py)}` : `L${n(px)} ${n(py)}`);
      alone &&= px === only[0] && py === only[1];
    }
    pen = true;
    lastY = py;
  }
  if (pen && s.stairs && s.until !== undefined && s.x.length && s.until > s.x[s.x.length - 1]) {
    parts.push(`H${n(X(s.until))}V${n(lastY)}`);
    alone = false;
  }
  ended();
  return { d: parts.join(""), dots };
}

/** A value range with room above and below (8 %); a flat one ±1, or ±10 % of it. */
export function padded(r: Range | null): Range {
  if (!r) return [0, 1];
  const [lo, hi] = r;
  if (lo === hi) return lo === 0 ? [-1, 1] : [lo - Math.abs(lo) * 0.1, hi + Math.abs(hi) * 0.1];
  const pad = (hi - lo) * 0.08;
  return [lo - pad, hi + pad];
}

/** What a ResultsPlot draws, as a figure: in time its traces over `x` (thinned to `px` points a trace), the events;
 * in x–y each trace against the first; in fft each spectrum over the time span `x`. `xScale` is the x axis' range
 * where the plot has one (x–y, fft), `y` each y axis' range by its scale (else the data's, padded). */
export function drawnFigure(
  drawn: readonly Drawn[],
  axes: readonly Axis[],
  o: {
    mode: PlotMode;
    x: Range;
    xScale?: Range;
    y?: Record<string, Range>;
    events?: readonly ResultsRecord[];
    end?: number;
    title?: string;
    grid?: boolean;
    px?: number;
    /** Each file's name, for a compared file's legend (`Motor speed, gain 2`). */
    files?: readonly string[];
  },
): SvgFigure {
  const px = o.px ?? 1400;
  const pairs = o.mode === "xy" ? xyPairs(drawn) : [];
  const listed = o.mode === "xy" ? pairs.map((p) => p.y) : drawn;
  // a name a signal and file (a vector's elements one): two signals may share a colour
  const legend = listed
    .filter(
      (d, i) =>
        listed.findIndex(
          (e) => e.trace.signal.id === d.trace.signal.id && e.trace.file === d.trace.file && e.diff === d.diff,
        ) === i,
    )
    .map((d) => ({
      label: `${d.diff ? "Δ " : ""}${d.trace.label}${d.trace.file && o.files?.[d.trace.file] ? `, ${o.files[d.trace.file]}` : ""}`,
      unit: d.unit,
      slot: d.slot,
      dash: d.dash,
    }));
  const base = { title: o.title, grid: o.grid, legend };
  if (o.mode === "xy") {
    const xs = pairs.map((p) => ({ ...p, data: xyData(p.x, p.y, 20_000) }));
    const on = axisUnits(xs.map((p) => p.y));
    const units = [...new Set(on)];
    const xr = o.xScale ?? padded(extent(...xs.map((p) => p.data.x)));
    return {
      ...base,
      x: { label: xs[0] ? axisName(xs[0].x) : "", range: xr },
      axes: units.map((unit, i) => ({
        unit,
        side: i ? "right" : "left",
        lane: 0,
        range: padded(extent(...xs.filter((_, j) => on[j] === unit).map((p) => p.data.y))),
      })),
      series: xs.map((p, j) => ({
        x: p.data.x,
        y: p.data.y,
        axis: units.indexOf(on[j]),
        slot: p.y.slot,
        dash: p.y.dash,
      })),
    };
  }
  if (o.mode === "fft") {
    const spectra = drawn.map((d) => ({ d, s: fftData(d, o.x[0], o.x[1]) }));
    const fs = spectra.flatMap(({ s }) => s.f);
    return {
      ...base,
      x: { label: "Hz", range: o.xScale ?? extent(fs) ?? [0, 1] },
      axes: [{ unit: "dB", side: "left", lane: 0, range: padded(extent(...spectra.map(({ s }) => s.db))) }],
      series: spectra.map(({ d, s }) => ({ x: s.f, y: s.db, axis: 0, slot: d.slot, dash: d.dash })),
    };
  }
  const [x0, x1] = drawableX(o.x, "time");
  return {
    ...base,
    x: { label: "t (s)", range: [x0, x1] },
    axes: axes.map((a) => ({
      unit: a.unit,
      side: a.side,
      lane: a.lane,
      range: o.y?.[a.scale] ?? padded(scaleExtent(drawn, a.scale, x0, x1)),
    })),
    series: drawn.map((d) => {
      const { t, v } = d.trace.minmax.thin(x0, x1, px);
      const y = new Float64Array(v.length);
      for (let i = 0; i < v.length; i++) y[i] = v[i] * d.conv.scale + d.conv.offset;
      return {
        x: t,
        y,
        axis: axes.findIndex((a) => a.scale === d.scale),
        slot: d.slot,
        dash: d.dash,
        stairs: d.trace.style !== "linear",
        until: d.trace.style === "hold" ? o.end : undefined,
      };
    }),
    events: (o.events ?? []).flatMap((e) =>
      typeof e.t === "number"
        ? [{ t: e.t, name: [e.name, e.value].filter((s) => typeof s === "string" && s).join(" ") }]
        : [],
    ),
  };
}

function extent(...arrays: ArrayLike<number>[]): Range | null {
  let lo = Number.POSITIVE_INFINITY,
    hi = Number.NEGATIVE_INFINITY;
  for (const a of arrays)
    for (let i = 0; i < a.length; i++) {
      const v = a[i];
      if (!Number.isFinite(v)) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  return lo <= hi ? [lo, hi] : null;
}

export type ResultsFigureOptions = {
  /** The view to draw: a `[[results.view]]`; by default the file's first view, else its first three signals. */
  view?: TomlTable;
  layout?: PlotLayout;
  /** The title over the plot: the file's title by default; false for none. */
  title?: string | false;
  /** The width in pixels a long run's lines are thinned for; 1400 by default. */
  px?: number;
};

/** A results file's view as a figure, which `figureSvg` draws: read with no DOM. `results` is the file, or the file
 * and the files compared with it (dashed). */
export async function resultsFigure(
  results: ResultsInput | readonly ResultsInput[],
  opts: ResultsFigureOptions = {},
): Promise<SvgFigure> {
  const files = Array.isArray(results) ? (results as readonly ResultsInput[]) : [results as ResultsInput];
  const main = files[0];
  const view = viewFrom(opts.view ?? main.views[0], main);
  const sources = files.map((r, i) => new TraceSource(r, i));
  const whole = view.mode !== "time";
  const traces: Trace[] = (await Promise.all(sources.map((s) => s.traces(view.signals, whole)))).flat();
  const shown = view.x;
  if (shown) await Promise.all(sources.map((s) => s.look(shown[0], shown[1], opts.px ?? 1400)));
  const { drawn, axes } = drawnOf(traces, view, { layout: opts.layout });
  const span = timeSpan(traces) ?? [0, 1];
  const y: Record<string, Range> = {};
  for (const a of axes) if (view.y[a.unit]) y[a.scale] = view.y[a.unit];
  const title = opts.title === false ? undefined : (opts.title ?? (main.manifest.title as string | undefined));
  return drawnFigure(drawn, axes, {
    mode: view.mode,
    x: view.x ?? span,
    y: view.mode === "time" ? y : undefined,
    events: view.mode === "time" ? await main.events() : [],
    end: span[1],
    title: typeof title === "string" ? title : undefined,
    files: files.map((f) => String(f.manifest.title ?? "")),
    px: opts.px,
  });
}

export type ResultsSvgOptions = SvgSize & ResultsFigureOptions & { theme?: "light" | "dark" };

/** A results file's view as a standalone SVG (the static form): `resultsFigure`, drawn. */
export async function resultsSvg(
  results: ResultsInput | readonly ResultsInput[],
  opts: ResultsSvgOptions = {},
): Promise<string> {
  const fig = await resultsFigure(results, opts);
  return figureSvg(fig, { width: opts.width, height: opts.height, inks: opts.inks ?? SVG_INKS[opts.theme ?? "light"] });
}
