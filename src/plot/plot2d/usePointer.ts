// Plot2D's pointer: the kit's shared one (core/pointer.ts: a drag pans or moves cursor A or B, a click pins the point
// under it, a move hovers, the wheel zooms about the pointer) over its y and y2 axes, and what the point under it is:
// the nearest curve point or layer value.
import type { RefObject } from "react";
import type uPlot from "uplot";
import { nearestSample } from "../core/interact.ts";
import { usePlotPointer } from "../core/pointer.ts";
import { sampleLayersHover, type Plot2DLayer } from "../layers2d.ts";
import { isLog } from "./axes.ts";
import type { AxisSpans, HoverReadout, Plot2DInput, PlotAxes, ViewLimitsRef } from "./types.ts";

/** The range each of the plot's axes shows. */
export function axisSpans(u: uPlot | null): AxisSpans {
  const span = (key: string) => {
    const s = u?.scales[key];
    return s?.min != null && s.max != null ? s.max - s.min : undefined;
  };
  return { x: span("x"), y: span("y"), y2: span("y2") };
}

/** The point at `p` (pixels in the plot): its data coordinates, and the nearest curve point or layer value, if near. */
export function sampleAt(
  u: uPlot,
  p: { x: number; y: number },
  input: readonly Plot2DInput[],
  hiddenSeries: ReadonlySet<number>,
  layers: readonly Plot2DLayer[],
  hiddenLayers: ReadonlySet<number>,
  hasY2: boolean,
): HoverReadout | null {
  const dataX = u.posToVal(p.x, "x");
  const dataY = u.posToVal(p.y, "y");
  if (!Number.isFinite(dataX) || !Number.isFinite(dataY)) return null;
  const y2 = hasY2 ? u.posToVal(p.y, "y2") : undefined;
  const xSpan = Math.abs((u.scales.x.max ?? 1) - (u.scales.x.min ?? 0)) || 1;
  const ySpan = Math.abs((u.scales.y.max ?? 1) - (u.scales.y.min ?? 0)) || 1;

  let snapX: number | undefined, snapY: number | undefined, z: number | undefined, label: string | undefined;
  let bestDist = 0.08;
  input.forEach((s, idx) => {
    if (hiddenSeries.has(idx) || s.secondaryY) return;
    const hit = nearestSample(s.x, s.y, dataX, dataY, xSpan, ySpan);
    if (hit && hit.dist < bestDist) {
      bestDist = hit.dist;
      snapX = hit.x;
      snapY = hit.y;
      label = s.label || undefined;
    }
  });
  const layerHit = sampleLayersHover(layers, hiddenLayers, dataX, dataY, xSpan, ySpan);
  if (layerHit) {
    if (layerHit.z !== undefined) {
      z = layerHit.z;
      label = layerHit.label;
    } else if (layerHit.snap && snapX === undefined) {
      snapX = layerHit.x;
      snapY = layerHit.y;
      label = layerHit.label;
    }
  }
  return { dataX, dataY, y2, z, snapX, snapY, label, spans: axisSpans(u) };
}

export type PointerOptions = {
  plot: RefObject<uPlot | null>;
  host: RefObject<HTMLDivElement | null>;
  interactive: boolean;
  axes: PlotAxes | undefined;
  hasY2: boolean;
  view: RefObject<ViewLimitsRef>;
  tool: RefObject<"pan" | "zoom">;
  cursors: RefObject<[number, number] | null>;
  setCursors: (c: [number, number]) => void;
  hover: RefObject<HoverReadout | null>;
  setHover: (h: HoverReadout | null) => void;
  pinned: RefObject<HoverReadout | null>;
  setPinned: (h: HoverReadout) => void;
  /** The point at `p`, as sampleAt finds it with the figure's curves and layers. */
  sample: (u: uPlot, p: { x: number; y: number }) => HoverReadout | null;
  /** Tells onViewChange the view the user moved to. */
  emitView: () => void;
  /** Back to the figure's own view. */
  onHome: () => void;
};

/** The plot's pointer handlers: the kit's shared pointer (core/pointer.ts) over Plot2D's y and y2 axes. */
export function usePlot2DPointer(o: PointerOptions) {
  const { axes, hasY2, view } = o;
  return usePlotPointer<HoverReadout>({
    plot: o.plot,
    host: o.host,
    interactive: o.interactive,
    x: { log: isLog(axes?.xscale), reverse: axes?.xreversed },
    yScales: () => [
      { key: "y", log: isLog(axes?.yscale), reverse: axes?.yreversed },
      ...(hasY2 ? [{ key: "y2", log: isLog(axes?.y2scale), reverse: axes?.y2reversed }] : []),
    ],
    setX: (r) => {
      view.current.x = r;
    },
    setY: (key, r) => {
      if (key === "y2") view.current.y2 = r;
      else view.current.y = r;
    },
    tool: o.tool,
    cursors: o.cursors,
    setCursors: o.setCursors,
    hover: o.hover,
    setHover: o.setHover,
    pinned: o.pinned,
    setPinned: o.setPinned,
    sample: o.sample,
    onView: o.emitView,
    onHome: o.onHome,
  });
}
