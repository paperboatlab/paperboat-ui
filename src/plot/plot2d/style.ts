// How a Plot2D curve is drawn: points to pixels, a colour or "none", a line style as a canvas dash, and the uPlot
// series for each curve (a line, its markers, or a scatter's).
import uPlot from "uplot";
import { seriesColor } from "../../theme/drawTokens.ts";
import { pathOf, strokeOnly } from "../resultsplot/draw.ts";
import { markerPaths } from "./markers.ts";
import type { Plot2DInput, PlotSeries } from "./types.ts";

export const PT = 96 / 72;

export const resolveColor = (value: string | undefined, fallback: string) => {
  if (!value || value === "none") return value === "none" ? "transparent" : fallback;
  return value;
};

export const dashOf = (style?: PlotSeries["lineStyle"] | string, width = 1) => {
  const w = Math.max(1, width);
  switch (style) {
    case "dashed":
      return [6 * w, 4 * w];
    case "dotted":
      return [1.5 * w, 3 * w];
    case "dashdot":
      return [6 * w, 3 * w, 1.5 * w, 3 * w];
    default:
      return [] as number[];
  }
};

/** The dot of a curve of one point, across (ResultsPlot's: radius 1.6 and half its line). */
const DOT_PX = 5;

/** Whether a curve's finite points are all one place, so no line shows it. */
export function isAlone(x: ArrayLike<number>, y: ArrayLike<number>): boolean {
  let at = -1;
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) continue;
    if (at < 0) at = i;
    else if (x[i] !== x[at] || y[i] !== y[at]) return false;
  }
  return at >= 0;
}

/** uPlot's series: the x axis's, then one a curve, shown unless the legend hid it. */
export function plotSeries(
  input: readonly Plot2DInput[],
  hidden: ReadonlySet<number>,
  /** The plot: its theme gives the curves their colours. */
  from?: Element | null,
  /** The curves as they are now: new numbers go into a plot that is there, and may bring or take a gap. */
  current: () => readonly Plot2DInput[] = () => input,
): uPlot.Series[] {
  const uSeries: uPlot.Series[] = [{}];
  const linear = uPlot.paths.linear!();
  input.forEach((s, index) => {
    const color = resolveColor(s.color, seriesColor(index, from));
    const lw = Math.max(0.75, (s.lineWidth ?? 1.5) * PT); // 2 px unless the figure says (brand.html §14)
    const scatter = s.mode === "scatter";
    const marker = s.marker === "none" ? "" : (s.marker ?? (scatter ? "o" : ""));
    const markerPx = Math.max(1, (scatter ? Math.sqrt(s.area ?? 36) : (s.markerSize ?? 6)) * PT);
    const face =
      scatter && s.filled !== false ? resolveColor(s.markerFill, color) : resolveColor(s.markerFill, "transparent");
    const custom = marker && marker !== "o";
    // a point alone (one sample) has no line: a dot, as ResultsPlot draws it
    const dot = !marker && !scatter && s.lineStyle !== "none" && isAlone(s.x, s.y);
    const scale = s.secondaryY ? "y2" : "y";
    // a line with a gap is drawn from the curve itself: uPlot's gaps cut a strip of x out of the drawing, which takes
    // other parts of a curve that turns back
    const path: uPlot.Series.PathBuilder = (u, i, from, to) => {
      const line = current()[i - 1]?.line;
      return line ? strokeOnly(pathOf(u, line, scale, {})) : linear(u, i, from, to);
    };
    uSeries.push({
      show: !hidden.has(index),
      label: s.label,
      scale,
      stroke: color,
      width: scatter ? 0 : lw,
      dash: scatter || s.lineStyle === "none" ? undefined : dashOf(s.lineStyle, lw),
      spanGaps: true,
      paths: scatter || s.lineStyle === "none" ? () => null : path,
      points: marker
        ? {
            show: true,
            size: markerPx,
            width: Math.max(0.5, lw * 0.75),
            stroke: color,
            fill: face,
            ...(custom ? { paths: markerPaths(marker, markerPx, face) } : {}),
          }
        : dot
          ? { show: true, size: DOT_PX, width: 0, fill: color }
          : { show: false },
    });
  });
  return uSeries;
}
