// How a Plot2D series is drawn: points to pixels, a colour or "none", and a line style as a canvas dash.
import type { PlotSeries } from "./types.ts";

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
