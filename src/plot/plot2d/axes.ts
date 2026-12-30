// A Plot2D's axes and scales for uPlot: the range a linear or a log scale gets (the user's view, else the figure's
// limits, else the data and layers), its ticks (the figure's own at Home, else nice or log ones) and their labels, and
// how wide the y axis's gutter is for them.
import type uPlot from "uplot";
import { heldWidth, type Held, Y_SLACK, yGutter } from "../core/gutter.ts";
import { token } from "../../theme/drawTokens.ts";
import { isDrawable, LEAST_X } from "../../scope/interact.ts";
import { fewTicks, niceTicks, spacedTicks, tickLabels } from "../ticks.ts";
import type { PlotAxes, ViewLimitsRef } from "./types.ts";

export const isLog = (scale?: string) => scale === "log";

export function autoRange(_u: uPlot, min: number, max: number): [number, number] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) {
    const d = Math.abs(min) * 0.1 || 1;
    return [min - d, max + d];
  }
  return [min, max];
}

export function logRange(_u: uPlot, min: number, max: number): [number, number] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= 0) return [1e-6, 1];
  if (min === max) return [min / 10, max * 10];
  return [min / 1.1, max * 1.1];
}

/** A scale's range, with room around its one value where it would be of no width (limits `[a, a]`, a linked view at one
 * point). On the x scale (`least`) uPlot would otherwise never redraw again (simplicial#594). */
const withRoom =
  (range: uPlot.Range.Function, log: boolean, least = 0): uPlot.Range.Function =>
  (u, min, max, key) => {
    const r = range(u, min, max, key) as [number, number];
    return isDrawable(r[0], r[1], least) ? r : log ? logRange(u, r[0], r[0]) : autoRange(u, r[0], r[0]);
  };

export const formatLogTick = (value: number) => {
  const exponent = Math.round(Math.log10(Math.abs(value)));
  return exponent === 0 ? "1" : `10^${exponent}`;
};

export function logTicks(min: number, max: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= 0 || min === max) return [];
  const out: number[] = [];
  for (let e = Math.ceil(Math.log10(min)); e <= Math.floor(Math.log10(max)); e++) out.push(10 ** e);
  return out;
}

/** fmtTick with `more` digits. */
const fmtTickTo = (value: number, more: number) => {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs !== 0 && (abs >= 1e5 || abs < 1e-3)) {
    const exp = Math.floor(Math.log10(abs));
    const mantissa = value / 10 ** exp;
    return `${Number(mantissa.toFixed(2 + more))}e${exp >= 0 ? "+" : ""}${exp}`;
  }
  return String(Number(value.toPrecision(6 + more)));
};

export const fmtTick = (value: number) => fmtTickTo(value, 0);
/** An axis's labels in fmtTick's style, neighbours never alike. */
const linearLabels = (splits: readonly number[]) => tickLabels(splits, fmtTickTo);

export function tickGutterWidth(
  ticks?: readonly number[],
  labels?: readonly string[],
  lim?: readonly [number, number],
  fallback = 38,
): number {
  const samples = labels?.length
    ? labels
    : ticks?.length
      ? linearLabels(ticks)
      : lim
        ? [fmtTick(lim[0]), fmtTick(lim[1])]
        : [];
  if (!samples.length) return fallback;
  const maxLen = samples.reduce((m, s) => Math.max(m, s.length), 1);
  return Math.max(28, Math.min(48, Math.ceil(maxLen * 5.5) + 15));
}

/** The colours an axis draws in; the grid's is read at each draw, as the grid turns on and off. */
export type AxisInks = { axis: string; frame: string; grid: () => string };

/** The font of the tick labels. */
export const tickFont = () => `11px ${token("--font-mono", "ui-monospace, monospace")}`;

/** The x axis, the y axis on its side, and the y2 axis on the other when there is one. `held` are the y axes' widths,
 * which grow with their labels. A `tile`'s (Plot2D) take half the room, and its y axes have at most three numbers. */
export function plotAxes(
  axes: PlotAxes | undefined,
  view: { current: ViewLimitsRef },
  hasY2: boolean,
  ink: AxisInks,
  held: { y: Held; y2: Held } = { y: heldWidth(Y_SLACK), y2: heldWidth(Y_SLACK) },
  tile = false,
): uPlot.Axis[] {
  const xLog = isLog(axes?.xscale);
  const yLog = isLog(axes?.yscale);
  const y2Log = isLog(axes?.y2scale);
  const primSide: 1 | 3 = axes?.ySide === "right" ? 1 : 3;

  const makeAxis = (
    scale: string,
    side: 0 | 1 | 2 | 3,
    showTicks: boolean,
    showLabels: boolean,
    least = 38,
  ): uPlot.Axis => ({
    scale,
    side,
    stroke: ink.axis,
    font: tickFont(),
    labelFont: `11px ${token("--font-sans", "system-ui, sans-serif")}`,
    gap: tile ? 2 : 4,
    // the y axis: as wide as its labels need (the tick, the gap and a hair besides), `least` at least
    size: !showLabels
      ? tile
        ? 5
        : 10
      : side === 2
        ? tile
          ? 18
          : 24
        : yGutter(
            scale === "y2" ? held.y2 : held.y,
            tile ? 14 : least,
            tickFont(),
            (showTicks ? (tile ? 3 : 5) : 0) + (tile ? 3 : 6),
          ),
    ticks: showTicks ? { show: true, stroke: ink.frame, width: 1, size: tile ? 3 : 5 } : { show: false },
    values: showLabels ? (_u, splits) => linearLabels(splits) : () => [],
    grid: {
      show: true,
      stroke: ink.grid,
      width: 1,
    },
  });

  const least = tickGutterWidth(axes?.yticks, axes?.yticklabels, axes?.ylim);
  const xAxis = makeAxis("x", 2, axes?.xticksvisible !== false, axes?.xticklabelsvisible !== false);
  const yAxis = makeAxis("y", primSide, axes?.yticksvisible !== false, axes?.yticklabelsvisible !== false, least);
  xAxis.splits = (u, _idx, smin, smax) => {
    if (view.current.x === null && axes?.xticks?.length) return axes.xticks;
    const width = (u.bbox?.width ?? Number.POSITIVE_INFINITY) / (globalThis.devicePixelRatio || 1);
    return xLog ? logTicks(smin, smax) : spacedTicks(smin, smax, 8, width, fmtTickTo);
  };
  xAxis.values =
    axes?.xticklabelsvisible === false
      ? () => []
      : (_u, splits) => {
          if (view.current.x === null && axes?.xticks?.length && axes.xticklabels?.length) {
            return splits.map((v) => axes.xticklabels![axes.xticks!.indexOf(v)] ?? fmtTick(v));
          }
          return xLog ? splits.map(formatLogTick) : linearLabels(splits);
        };
  /** A y axis's ticks, or the few of them a tile has room for. */
  const fitted = (u: uPlot, scale: string, ticks: number[], min: number, max: number) =>
    tile
      ? fewTicks(
          ticks.filter((v) => v >= min && v <= max),
          (v) => u.valToPos(v, scale),
        )
      : ticks;
  yAxis.splits = (u, _idx, smin, smax) => {
    if (view.current.y === null && axes?.yticks?.length) return fitted(u, "y", axes.yticks, smin, smax);
    return fitted(u, "y", yLog ? logTicks(smin, smax) : niceTicks(smin, smax, 8), smin, smax);
  };
  yAxis.values =
    axes?.yticklabelsvisible === false
      ? () => []
      : (_u, splits) => {
          if (view.current.y === null && axes?.yticks?.length && axes.yticklabels?.length) {
            return splits.map((v) => axes.yticklabels![axes.yticks!.indexOf(v)] ?? fmtTick(v));
          }
          return yLog ? splits.map(formatLogTick) : linearLabels(splits);
        };

  const allAxes: uPlot.Axis[] = [xAxis, yAxis];
  if (hasY2) {
    const y2Least = tickGutterWidth(axes?.y2ticks, axes?.y2ticklabels, axes?.y2lim);
    const y2Axis = makeAxis("y2", primSide === 3 ? 1 : 3, true, true, y2Least);
    y2Axis.grid = { show: false };
    y2Axis.splits = (u, _idx, smin, smax) => {
      if (view.current.y2 === null && axes?.y2ticks?.length) return fitted(u, "y2", axes.y2ticks, smin, smax);
      return fitted(u, "y2", y2Log ? logTicks(smin, smax) : niceTicks(smin, smax, 8), smin, smax);
    };
    y2Axis.values = (_u, splits) => {
      if (view.current.y2 === null && axes?.y2ticks?.length && axes.y2ticklabels?.length) {
        return splits.map((v) => axes.y2ticklabels![axes.y2ticks!.indexOf(v)] ?? fmtTick(v));
      }
      return y2Log ? splits.map(formatLogTick) : linearLabels(splits);
    };
    allAxes.push(y2Axis);
  }
  return allAxes;
}

/** A layer's own extent on an axis, from layersBounds. */
type LayerLim = [number, number] | null;

/** The x, y and (with a second axis) y2 scales; `hasData` is whether any curve has points. The layers' extent is read
 * each time a range is taken: new layers move the axes of a plot that is at Home. */
export function plotScales(
  axes: PlotAxes | undefined,
  view: { current: ViewLimitsRef },
  layerBounds: { current: { primary: { x: LayerLim; y: LayerLim }; secondary: { y: LayerLim } } },
  hasY2: boolean,
  hasData: boolean,
): uPlot.Scales {
  const xLog = isLog(axes?.xscale);
  const yLog = isLog(axes?.yscale);
  const y2Log = isLog(axes?.y2scale);
  const resolveScaleRange =
    (
      override: () => [number, number] | null,
      fixed: [number, number] | undefined,
      layers: () => LayerLim,
      log: boolean,
    ): uPlot.Range.Function =>
    (u, min, max) => {
      const layerLim = layers();
      const ov = override();
      if (ov && Number.isFinite(ov[0]) && Number.isFinite(ov[1])) return ov;
      if (fixed && fixed.length === 2 && Number.isFinite(fixed[0]) && Number.isFinite(fixed[1])) return fixed;
      if (layerLim && Number.isFinite(layerLim[0]) && Number.isFinite(layerLim[1])) {
        if (Number.isFinite(min) && Number.isFinite(max) && hasData) {
          return log
            ? logRange(u, Math.min(min, layerLim[0]), Math.max(max, layerLim[1]))
            : autoRange(u, Math.min(min, layerLim[0]), Math.max(max, layerLim[1]));
        }
        return autoRange(u, layerLim[0], layerLim[1]);
      }
      return log ? logRange(u, min, max) : autoRange(u, min, max);
    };

  const scales: uPlot.Scales = {
    x: {
      time: false,
      dir: axes?.xreversed ? -1 : 1,
      ...(xLog ? { distr: 3, log: 10 } : {}),
      range: withRoom(
        resolveScaleRange(
          () => view.current.x,
          axes?.xlim,
          () => layerBounds.current.primary.x,
          xLog,
        ),
        xLog,
        LEAST_X,
      ),
    },
    y: {
      time: false,
      dir: axes?.yreversed ? -1 : 1,
      ...(yLog ? { distr: 3, log: 10 } : {}),
      range: withRoom(
        resolveScaleRange(
          () => view.current.y,
          axes?.ylim,
          () => layerBounds.current.primary.y,
          yLog,
        ),
        yLog,
      ),
    },
  };
  if (hasY2) {
    scales.y2 = {
      time: false,
      dir: axes?.y2reversed ? -1 : 1,
      ...(y2Log ? { distr: 3, log: 10 } : {}),
      range: withRoom(
        resolveScaleRange(
          () => view.current.y2,
          axes?.y2lim,
          () => layerBounds.current.secondary.y,
          y2Log,
        ),
        y2Log,
      ),
    };
  }
  return scales;
}
