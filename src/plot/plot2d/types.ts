// What a Plot2D takes: its curves, layers and axes as the plot library's figure has them, and the view it reports.
import type { Interpreter } from "../TexText.tsx";
import type { Plot2DLayer } from "../layers2d.ts";

export type PlotText = { text: string; interpreter?: Interpreter };

export type PlotSeries = {
  x?: number[];
  y?: number[];
  /** A legend entry, from `DisplayName` or `legend`. */
  label?: string;
  color?: string;
  /** MATLAB `LineStyle`: -, --, :, -. or none (resolved by the kernel). */
  lineStyle?: "solid" | "dashed" | "dotted" | "dashdot" | "none";
  /** MATLAB `LineWidth`, in points. */
  lineWidth?: number;
  /** MATLAB marker name or symbol (o, +, *, ., x, s, d, ^, v, >, <, p, h, _, |). */
  marker?: string;
  /** Marker size in points. */
  markerSize?: number;
  /** A marker fill; absent or "none" is hollow. */
  markerFill?: string;
  /** Numeric scatter marker area (points squared), the third `scatter` argument. */
  area?: number;
  /** A scatter draws points only; a line series may also carry markers. */
  mode?: "line" | "scatter";
  /** A line's point count can be large; scatter can ask for filled points. */
  filled?: boolean;
  /** Plot on the right-hand secondary Y axis. */
  secondaryY?: boolean;
};

export type PlotLegendEntry = {
  label: string;
  line?: { color: string; linestyle?: string; linewidth?: number };
  marker?: { shape: string; color: string; size?: number; strokecolor?: string };
  patch?: { color: string; strokecolor?: string };
};

export type PlotLegend = {
  labels?: string[];
  entries?: PlotLegendEntry[];
  location?: string;
  show?: boolean;
  interpreter?: Interpreter;
};

export type PlotAxes = {
  title?: PlotText;
  subtitle?: PlotText;
  xlabel?: PlotText;
  ylabel?: PlotText;
  ylabel2?: PlotText;
  legend?: PlotLegend;
  xlim?: [number, number];
  ylim?: [number, number];
  y2lim?: [number, number];
  xscale?: "linear" | "log";
  yscale?: "linear" | "log";
  y2scale?: "linear" | "log";
  xreversed?: boolean;
  yreversed?: boolean;
  y2reversed?: boolean;
  ySide?: "left" | "right";
  xticks?: number[];
  yticks?: number[];
  y2ticks?: number[];
  xticklabels?: string[];
  yticklabels?: string[];
  y2ticklabels?: string[];
  grid?: boolean;
  xgrid?: boolean;
  ygrid?: boolean;
  box?: boolean;
  topspine?: boolean;
  bottomspine?: boolean;
  leftspine?: boolean;
  rightspine?: boolean;
  xticksvisible?: boolean;
  yticksvisible?: boolean;
  xticklabelsvisible?: boolean;
  yticklabelsvisible?: boolean;
  background?: string;
  /** on, off, tight, equal, auto… (`axis`). */
  axis?: string;
  interpreter?: Interpreter;
};

export type PlotViewLimits = {
  x?: [number, number] | null;
  y?: [number, number] | null;
  y2?: [number, number] | null;
};

export type PlotViewState = {
  limits: [number, number, number, number];
  y2lim?: [number, number];
  gridVisible: boolean;
  atHome: boolean;
};

export type Plot2DProps = {
  series: PlotSeries[];
  layers?: readonly Plot2DLayer[];
  axes?: PlotAxes;
  /** A figure with no series still draws empty MATLAB axes. */
  title?: string;
  className?: string;
  /** Enable interactive Pan / Box-Zoom / Wheel-Zoom / Hover Readout / A-B Cursors / Home (default true). */
  interactive?: boolean;
  /** A figure on a small card (a Board's Compact and Normal), where the drawing keeps the room: the bar lies over it
   *  and shows under the pointer or with the keys in the plot; the title is one line, cut where it must and whole in
   *  its tooltip; the legend stands on the title's line, or shows with the bar where it doesn't fit; the y axis has at
   *  most three numbers, the margins are half, and the x label is the plot's tooltip. */
  tile?: boolean;
  /** The wheel zooms always, or only with Ctrl (a plot in a page that scrolls, as in a note). */
  wheel?: "always" | "ctrl";
  /** Optional external viewport synchronization (e.g. linked axes). */
  viewLimits?: PlotViewLimits | null;
  /** Called on user zoom/pan/home/grid changes. */
  onViewChange?: (view: PlotViewState) => void;
};

/** A curve as Plot2D draws it: its finite points only (and only positive ones on a log axis), its legend label. Where a
 * value between two of them is not there, `line` is the curve as it came, NaN for each such one: its line has gaps. */
export type Plot2DInput = PlotSeries & { x: number[]; y: number[]; label: string; line?: { t: number[]; v: number[] } };

/** The point under the pointer, or a pinned one: where it is, and the curve or layer point it snapped to. */
export type HoverReadout = {
  dataX: number;
  dataY: number;
  y2?: number;
  z?: number;
  snapX?: number;
  snapY?: number;
  label?: string;
  /** The curve it snapped to, so that a pinned point can follow its new numbers. */
  curve?: number;
  /** How much each axis showed there: its readout's digits. */
  spans?: AxisSpans;
};

/** The range each axis shows, end to end. */
export type AxisSpans = { x?: number; y?: number; y2?: number };

/** The view the user has panned or zoomed to, an axis at a time; null is the axis at Home. */
export type ViewLimitsRef = { x: [number, number] | null; y: [number, number] | null; y2: [number, number] | null };
