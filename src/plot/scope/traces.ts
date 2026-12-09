// How the Scope draws a channel and labels it: its modes and draw styles, a trace's colour and dash by its place
// (the legend's line the same), its uPlot series, a lane's tick label, and a channel's newest value.
import uPlot from "uplot";
import { seriesColor, token } from "../../theme/drawTokens.ts";
import { formatNumber } from "../../values/format.ts";
import type { Shown } from "./data.ts";
import type { DrawStyle, ScopeMode } from "./types.ts";

export const MODES: ScopeMode[] = ["time", "xy", "fft"];
export const DRAWS: DrawStyle[] = ["line", "line+points", "points", "smooth"];
/** Channel k: trace colour k mod 8 (the screen's own: trace 1 is the accent, live data), the same as its
    legend line; solid for 1–6, dashed 7–12, dotted from 13. */
export const dashOf = (k: number) => (k < 6 ? [] : k < 12 ? [6, 4] : [1.5, 3]);
export const colourOf = (k: number, _css: CSSStyleDeclaration, from?: Element | null) =>
  token(`--trace-${(k % 8) + 1}`, seriesColor(k, from), from);
/** A lane's tick label: short, with a true minus. */
export const tick = (v: number) => formatNumber(v);
export const lastOf = (buf: { values: ArrayLike<number> }) => buf.values[buf.values.length - 1];

// xy: the trail, in order, as a path through the facet's points.
const trail: uPlot.Series.PathBuilder = (u, sidx) => {
  const [xs, ys] = u.data[sidx] as unknown as [number[], number[]];
  const p = new Path2D();
  const scale = u.series[sidx].scale ?? "y";
  xs.forEach((x, i) => {
    const px = u.valToPos(x, "x", true),
      py = u.valToPos(ys[i], scale, true);
    if (i) p.lineTo(px, py);
    else p.moveTo(px, py);
  });
  return { stroke: p, fill: null, clip: null, band: null, gaps: null, flags: 0 } as unknown as uPlot.Series.Paths;
};

/** uPlot's series: the x one, then a channel each (in xy, every one after the first, which is x). */
export function scopeSeries(
  mode: ScopeMode,
  draw: DrawStyle,
  shown: readonly Shown[],
  css: CSSStyleDeclaration,
  screen: string,
  scaleOf: (unit: string | undefined) => string,
): uPlot.Series[] {
  const pathOf = (): uPlot.Series["paths"] =>
    draw === "points" ? () => null : draw === "smooth" ? uPlot.paths.spline!() : uPlot.paths.linear!();
  const series: uPlot.Series[] = [{}];
  const list = mode === "xy" ? shown.slice(1) : shown;
  for (const { c, k } of list) {
    const stroke = colourOf(k, css);
    series.push({
      label: c.label,
      stroke,
      width: 1.5,
      dash: dashOf(k),
      scale: mode === "fft" ? "y" : scaleOf(c.unit),
      spanGaps: true,
      paths: mode === "xy" ? trail : pathOf(),
      points: {
        show: draw === "points" || draw === "line+points",
        size: draw === "points" ? 4 : 5,
        width: 1,
        stroke,
        fill: draw === "points" ? stroke : screen,
      },
    });
  }
  return series;
}
