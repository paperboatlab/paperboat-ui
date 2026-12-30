// A shared scatter plot on the Scope's uPlot renderer: x/y points, the same axes and grid, no
// line. It lives here so an app never draws its own chart canvas.
import { seriesColor } from "../theme/drawTokens.ts";
import { useEffect, useRef } from "react";
import uPlot from "uplot";
import { heldWidth, textWidth, X_SLACK, xEdge, Y_SLACK, yGutter } from "./core/gutter.ts";
import { sharpCanvas } from "./core/zoom.ts";
import { localTick, tickLabels, tickSpace } from "./ticks.ts";

export type ScatterProps = {
  points: readonly (readonly [number, number])[];
  color?: string;
};

export function Scatter({ points, color = seriesColor(0) }: ScatterProps) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const css = getComputedStyle(el);
    const ink = css.getPropertyValue("--text-on-screen-muted").trim() || "#8a8a84";
    const font = `11px ${css.getPropertyValue("--font-mono").trim() || "monospace"}`;
    const grid = { stroke: css.getPropertyValue("--grid-line").trim() || "#333", width: 1, dash: [2, 4] };
    // numbers as uPlot writes them, but neighbouring ticks never alike; the axes make room for them
    const values = (_u: uPlot, splits: number[]) => tickLabels(splits, localTick);
    const axis = { stroke: ink, font, grid, ticks: { show: false }, values };
    const x = {
      ...axis,
      // ticks far enough apart for their labels: one digit more than the ends have, as a step of 2.5 writes
      space: (u: uPlot, _i: number, min: number, max: number, length: number) => {
        const widest = textWidth(u.ctx, font, [`${localTick(min)}.5`, `${localTick(max)}.5`]);
        return Math.max(tickSpace(min, max, length, 50, localTick), Math.min(widest + 8, length / 2));
      },
    };
    const y = { ...axis, size: yGutter(heldWidth(Y_SLACK), 50, font, 8) };
    const plot = new uPlot(
      {
        width: el.clientWidth || 320,
        height: el.clientHeight || 200,
        legend: { show: false },
        // the first and last x labels hang over the frame: their room, as Plot2D gives it
        padding: [8, xEdge(heldWidth(X_SLACK), 14, font), 0, xEdge(heldWidth(X_SLACK), 0, font)],
        scales: { x: { time: false }, y: { time: false } },
        axes: [x, y],
        series: [
          {},
          {
            stroke: color,
            width: 0,
            paths: () => null,
            points: { show: true, size: 4, width: 0, fill: color, stroke: color },
          },
        ],
        cursor: { show: false },
        plugins: [sharpCanvas()],
      },
      [points.map(([x]) => x), points.map(([, y]) => y)],
      el,
    );
    const observer = new ResizeObserver(() => plot.setSize({ width: el.clientWidth, height: el.clientHeight }));
    observer.observe(el);
    return () => {
      observer.disconnect();
      plot.destroy();
    };
  }, [points, color]);

  return <div className="pb-scatter" ref={host} aria-label="scatter plot" />;
}
