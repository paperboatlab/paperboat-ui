// Where Plot2D's legend goes, and whether it has one. A figure that names no place (or "best") has it in the corner
// where it covers the least of the curves and layers.
import type uPlot from "uplot";
import type { Plot2DLayer } from "../layers2d.ts";
import type { Plot2DInput, PlotAxes } from "./types.ts";

const LEGEND_CLASS: Record<string, string> = {
  northeast: "ne",
  northwest: "nw",
  southeast: "se",
  southwest: "sw",
  north: "n",
  south: "s",
  east: "e",
  west: "w",
  outside: "ne",
  rt: "ne",
  lt: "nw",
  rb: "se",
  lb: "sw",
  ct: "n",
  cb: "s",
  rc: "e",
  lc: "w",
};

/** Whether the figure has a legend: its own entries, or one asked for or implied by a label, with something drawn. */
export function legendShown(
  axes: PlotAxes | undefined,
  labels: readonly string[],
  curves: number,
  layers: readonly Plot2DLayer[],
): boolean {
  const legendLabels = axes?.legend?.labels;
  return Boolean(
    axes?.legend?.entries?.length ||
      (axes?.legend?.show !== false &&
        (axes?.legend?.show === true || labels.some(Boolean) || layers.some((l) => l.label)) &&
        (curves > 0 || layers.length > 0) &&
        (labels.some(Boolean) || Boolean(legendLabels?.length) || layers.some((l) => Boolean(l.label)))),
  );
}

/** The corner class of a legend location (the plot library's names, and its short ones); northeast if unknown. */
export const legendCorner = (location?: string) => LEGEND_CLASS[(location ?? "northeast").toLowerCase()] ?? "ne";

/** Whether a location leaves the corner to the plot. */
export const choosesCorner = (location?: string) => !location || location.toLowerCase() === "best";

/** The corners a legend with no place takes, the first of equals first. */
export const CORNERS = ["ne", "nw", "se", "sw"] as const;
export type Corner = (typeof CORNERS)[number];

export type Box = { left: number; top: number; right: number; bottom: number };

/** The plot area in pixels: where a value is drawn, its size, and the x range shown (a line given by its slope). */
export type PlotPixels = {
  x: (v: number) => number;
  y: (v: number, secondary: boolean) => number;
  width: number;
  height: number;
  xRange: readonly [number, number];
};

/** How much each box would cover: the pieces of the curves and layers (a point, a stretch of line, a filled shape)
 * that reach into it. */
export function covered(
  boxes: readonly Box[],
  at: PlotPixels,
  curves: readonly Plot2DInput[],
  layers: readonly Plot2DLayer[],
): number[] {
  const counts = boxes.map(() => 0);
  // from one pixel to another: a line, or with `filled` the rectangle they span
  const piece = (x1: number, y1: number, x2: number, y2: number, filled = false) => {
    if (!Number.isFinite(x1 + y1 + x2 + y2)) return;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if ((x1 < b.left && x2 < b.left) || (x1 > b.right && x2 > b.right)) continue;
      if ((y1 < b.top && y2 < b.top) || (y1 > b.bottom && y2 > b.bottom)) continue;
      if (!filled) {
        // a line with all four corners of the box on one side of it passes the box by
        const l = (y2 - y1) * (b.left - x1),
          r = (y2 - y1) * (b.right - x1),
          t = (x2 - x1) * (b.top - y1),
          u = (x2 - x1) * (b.bottom - y1);
        if ((l > t && l > u && r > t && r > u) || (l < t && l < u && r < t && r < u)) continue;
      }
      counts[i]++;
    }
  };
  const point = (x: number, y: number) => piece(x, y, x, y);
  // points, each joined to the one before it when `joined`
  const path = (xs: ArrayLike<number>, ys: ArrayLike<number>, secondary: boolean, joined: boolean) => {
    let px = Number.NaN,
      py = Number.NaN;
    for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
      const x = at.x(xs[i]),
        y = at.y(ys[i], secondary);
      if (joined && Number.isFinite(px + py)) piece(px, py, x, y);
      else point(x, y);
      px = x;
      py = y;
    }
  };
  for (const s of curves) path(s.x, s.y, !!s.secondaryY, s.mode !== "scatter");
  for (const l of layers) {
    const second = !!l.secondaryY;
    const x = at.x,
      y = (v: number) => at.y(v, second);
    switch (l.kind) {
      case "lines":
      case "scatterlines":
      case "poly":
        path(l.x, l.y, second, true);
        break;
      case "scatter":
        path(l.x, l.y, second, false);
        break;
      case "series":
      case "multiline":
        for (const s of l.series) path(l.x, s.y, second, true);
        break;
      case "stairs":
        for (let i = 0; i + 1 < l.x.length; i++) {
          piece(x(l.x[i]), y(l.y[i]), x(l.x[i + 1]), y(l.y[i]));
          piece(x(l.x[i + 1]), y(l.y[i]), x(l.x[i + 1]), y(l.y[i + 1]));
        }
        break;
      case "linesegments":
        for (let i = 0; i + 1 < l.x.length; i += 2) piece(x(l.x[i]), y(l.y[i]), x(l.x[i + 1]), y(l.y[i + 1]));
        break;
      case "stem":
        for (let i = 0; i < l.x.length; i++) piece(x(l.x[i]), y(l.baseline[i] ?? l.baseline[0]), x(l.x[i]), y(l.y[i]));
        break;
      case "barplot":
      case "hist":
        for (let i = 0; i < l.x0.length; i++) piece(x(l.x0[i]), y(l.y0[i]), x(l.x1[i]), y(l.y1[i]), true);
        break;
      case "errorbars":
        for (let i = 0; i < l.x.length; i++) {
          if (l.direction === "x") piece(x(l.x[i] - l.low[i]), y(l.y[i]), x(l.x[i] + l.high[i]), y(l.y[i]));
          else piece(x(l.x[i]), y(l.y[i] - l.low[i]), x(l.x[i]), y(l.y[i] + l.high[i]));
        }
        break;
      case "band":
        for (let i = 0; i + 1 < l.x.length; i++) {
          const lo = Math.min(l.lo[i], l.lo[i + 1]),
            hi = Math.max(l.hi[i], l.hi[i + 1]);
          piece(x(l.x[i]), y(lo), x(l.x[i + 1]), y(hi), true);
        }
        break;
      case "area":
        for (let i = 0; i + 1 < l.x.length; i++) {
          const lo = Math.min(l.baseline, l.y[i], l.y[i + 1]),
            hi = Math.max(l.baseline, l.y[i], l.y[i + 1]);
          piece(x(l.x[i]), y(lo), x(l.x[i + 1]), y(hi), true);
        }
        break;
      case "heatmap":
      case "image":
        piece(x(l.xe[0]), y(l.ye[0]), x(l.xe[l.nx]), y(l.ye[l.ny]), true);
        break;
      case "contour":
        for (const { coords: c } of l.groups)
          for (let i = 0; i + 3 < c.length; i += 4) piece(x(c[i]), y(c[i + 1]), x(c[i + 2]), y(c[i + 3]));
        break;
      case "contourf":
        for (const band of l.bands)
          for (const c of band.polygons)
            for (let i = 2; i + 1 < c.length; i += 2) piece(x(c[i - 2]), y(c[i - 1]), x(c[i]), y(c[i + 1]));
        break;
      // their ends are parts of the plot's width and height, not values
      case "hlines":
        for (let i = 0; i < l.values.length; i++) {
          const v = y(l.values[i]);
          piece((l.min[i] ?? 0) * at.width, v, (l.max[i] ?? 1) * at.width, v);
        }
        break;
      case "vlines":
        for (let i = 0; i < l.values.length; i++) {
          const v = x(l.values[i]);
          piece(v, (1 - (l.min[i] ?? 0)) * at.height, v, (1 - (l.max[i] ?? 1)) * at.height);
        }
        break;
      case "ablines": {
        const [from, to] = at.xRange;
        for (let i = 0; i < Math.min(l.a.length, l.b.length); i++)
          piece(x(from), y(l.a[i] + l.b[i] * from), x(to), y(l.a[i] + l.b[i] * to));
        break;
      }
      case "text":
        for (const item of l.items) point(x(item.x), y(item.y));
        break;
      case "annotation":
        point(x(l.x), y(l.y));
        point(x(l.xt), y(l.yt));
        break;
      case "mesh2d":
        for (const t of l.triangles)
          piece(x(Math.min(...t.x)), y(Math.min(...t.y)), x(Math.max(...t.x)), y(Math.max(...t.y)), true);
        break;
    }
  }
  return counts;
}

/** The corner that covers the least, by `counts` in the order of `CORNERS`: `now` stays while none covers less. */
export function emptiestCorner(counts: readonly number[], now: Corner): Corner {
  const least = Math.min(...counts);
  return counts[CORNERS.indexOf(now)] === least ? now : CORNERS[counts.indexOf(least)];
}

/** The corner where the legend beside `host` covers least of what `u` draws, `now` while none covers less; undefined
 * while the plot or its legend has no size to judge by. */
export function freeCorner(
  u: uPlot,
  host: HTMLElement,
  curves: readonly Plot2DInput[],
  layers: readonly Plot2DLayer[],
  now: Corner,
): Corner | undefined {
  const legend = host.parentElement?.querySelector<HTMLElement>(":scope > .pb-plot2d-legend");
  const dpr = devicePixelRatio || 1;
  const width = u.bbox.width / dpr,
    height = u.bbox.height / dpr;
  if (!legend?.offsetWidth || !width || !height) return;
  // offsets, not rects: the plot may sit on a canvas that is zoomed
  const left = host.offsetLeft + u.bbox.left / dpr,
    top = host.offsetTop + u.bbox.top / dpr;
  const was = legend.className;
  // each corner as the style sheet places it
  const boxes = CORNERS.map((corner) => {
    legend.className = `pb-plot2d-legend ${corner}`;
    const x = legend.offsetLeft - left,
      y = legend.offsetTop - top;
    return { left: x, top: y, right: x + legend.offsetWidth, bottom: y + legend.offsetHeight };
  });
  legend.className = was;
  // a scale's mapping, worked out once: uPlot's own call for each sample costs several times the counting
  const mapping = (key: string) => {
    const { min = 0, max = 1, distr } = u.scales[key];
    const f = distr === 3 ? Math.log10 : (v: number) => v;
    const from = u.valToPos(min, key),
      zero = f(min),
      per = (u.valToPos(max, key) - from) / (f(max) - zero);
    return (v: number) => from + (f(v) - zero) * per;
  };
  const x = mapping("x"),
    y = mapping("y"),
    y2 = u.scales.y2 ? mapping("y2") : y;
  const at: PlotPixels = {
    x,
    y: (v, secondary) => (secondary ? y2 : y)(v),
    width,
    height,
    xRange: [u.scales.x.min ?? 0, u.scales.x.max ?? 1],
  };
  return emptiestCorner(covered(boxes, at, curves, layers), now);
}
