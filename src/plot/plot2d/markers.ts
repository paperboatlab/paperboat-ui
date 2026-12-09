// The plot library's marker shapes (square, diamond, triangles, stars, +, x…) as uPlot point paths.
import type uPlot from "uplot";

export function markerPaths(marker: string, sizePx: number, fill: string) {
  const shape =
    marker === "square"
      ? "s"
      : marker === "diamond"
        ? "d"
        : marker === "pentagram"
          ? "p"
          : marker === "hexagram"
            ? "h"
            : marker === "none"
              ? ""
              : marker;
  // uPlot's data is aligned: x is u.data[0] and this series' y is u.data[seriesIdx], with a gap (null) where another
  // curve has a point and this one has none. A null path would stop uPlot's whole draw, so none is an empty one.
  return (u: uPlot, seriesIdx: number, idx0 = 0, idx1 = Number.POSITIVE_INFINITY): uPlot.Series.Points.Paths => {
    const xs = u.data[0] as ArrayLike<number | null | undefined>;
    const ys = u.data[seriesIdx] as ArrayLike<number | null | undefined>;
    const strokePath = new Path2D();
    const fillPath = new Path2D();
    if (!xs?.length || !ys?.length) return { stroke: strokePath, fill: null, flags: 0 };
    const scale = u.series[seriesIdx]?.scale ?? "y";
    const r = Math.max(1, sizePx / 2);
    const polygon = (x: number, y: number, n: number, rotation: number) => {
      const path = new Path2D();
      for (let k = 0; k < n; k++) {
        const a = rotation + (k * 2 * Math.PI) / n;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (k) path.lineTo(px, py);
        else path.moveTo(px, py);
      }
      path.closePath();
      return path;
    };
    for (let i = Math.max(0, idx0); i <= Math.min(idx1, xs.length - 1); i++) {
      const xv = xs[i];
      const yv = ys[i];
      if (xv == null || yv == null) continue;
      const x = u.valToPos(xv, "x", true);
      const y = u.valToPos(yv, scale, true);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (shape === "o" || shape === "") {
        const p = new Path2D();
        p.arc(x, y, r, 0, Math.PI * 2);
        p.closePath();
        fillPath.addPath(p);
        strokePath.addPath(p);
      } else if (shape === "+") {
        strokePath.moveTo(x - r, y);
        strokePath.lineTo(x + r, y);
        strokePath.moveTo(x, y - r);
        strokePath.lineTo(x, y + r);
      } else if (shape === "x") {
        strokePath.moveTo(x - r, y - r);
        strokePath.lineTo(x + r, y + r);
        strokePath.moveTo(x + r, y - r);
        strokePath.lineTo(x - r, y + r);
      } else if (shape === "*") {
        strokePath.moveTo(x - r, y);
        strokePath.lineTo(x + r, y);
        strokePath.moveTo(x - r * 0.5, y - r * 0.87);
        strokePath.lineTo(x + r * 0.5, y + r * 0.87);
        strokePath.moveTo(x - r * 0.5, y + r * 0.87);
        strokePath.lineTo(x + r * 0.5, y - r * 0.87);
      } else if (shape === ".") {
        const p = new Path2D();
        p.arc(x, y, Math.max(1, r * 0.45), 0, Math.PI * 2);
        p.closePath();
        fillPath.addPath(p);
        strokePath.addPath(p);
      } else if (shape === "_") {
        strokePath.moveTo(x - r, y);
        strokePath.lineTo(x + r, y);
      } else if (shape === "|") {
        strokePath.moveTo(x, y - r);
        strokePath.lineTo(x, y + r);
      } else if (shape === "s") {
        const p = new Path2D();
        p.rect(x - r, y - r, r * 2, r * 2);
        fillPath.addPath(p);
        strokePath.addPath(p);
      } else if (shape === "d") {
        const p = polygon(x, y, 4, -Math.PI / 2);
        fillPath.addPath(p);
        strokePath.addPath(p);
      } else if (shape === "^") {
        const p = polygon(x, y, 3, -Math.PI / 2);
        fillPath.addPath(p);
        strokePath.addPath(p);
      } else if (shape === "v") {
        const p = polygon(x, y, 3, Math.PI / 2);
        fillPath.addPath(p);
        strokePath.addPath(p);
      } else if (shape === ">") {
        const p = polygon(x, y, 3, 0);
        fillPath.addPath(p);
        strokePath.addPath(p);
      } else if (shape === "<") {
        const p = polygon(x, y, 3, Math.PI);
        fillPath.addPath(p);
        strokePath.addPath(p);
      } else if (shape === "p") {
        const p = polygon(x, y, 5, -Math.PI / 2);
        fillPath.addPath(p);
        strokePath.addPath(p);
      } else if (shape === "h") {
        const p = polygon(x, y, 6, -Math.PI / 2);
        fillPath.addPath(p);
        strokePath.addPath(p);
      }
    }
    return { stroke: strokePath, fill: fill === "transparent" ? null : fillPath, flags: 0 };
  };
}
