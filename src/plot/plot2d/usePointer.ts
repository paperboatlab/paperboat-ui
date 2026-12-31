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
  let curve: number | undefined;
  let bestDist = 0.08;
  input.forEach((s, idx) => {
    if (hiddenSeries.has(idx) || s.secondaryY) return;
    const hit = nearestSample(s.x, s.y, dataX, dataY, xSpan, ySpan);
    if (hit && hit.dist < bestDist) {
      bestDist = hit.dist;
      snapX = hit.x;
      snapY = hit.y;
      label = s.label || undefined;
      curve = idx;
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
  return { dataX, dataY, y2, z, snapX, snapY, label, curve, spans: axisSpans(u) };
}

/** A pinned point once the numbers are others: its x on its curve, or what a layer has where it was; null when that is
 * gone, so it never says an old number. A point on nothing is only a place, and stays. */
export function pinAfter(
  u: uPlot,
  pin: HoverReadout,
  input: readonly Plot2DInput[],
  sample: PointerOptions["sample"],
): HoverReadout | null {
  const at = (x: number, y: number) => ({ x: u.valToPos(x, "x"), y: u.valToPos(y, "y") });
  const y2At = (y: number) => (pin.y2 === undefined ? undefined : u.posToVal(u.valToPos(y, "y"), "y2"));
  if (pin.curve !== undefined && pin.z === undefined) {
    const s = input[pin.curve];
    // several points at that x (a vertical line): the one nearest to where it was
    let best = -1;
    for (let i = 0; i < (s?.x.length ?? 0); i++)
      if (s.x[i] === pin.snapX && (best < 0 || Math.abs(s.y[i] - pin.snapY!) < Math.abs(s.y[best] - pin.snapY!)))
        best = i;
    if (best < 0) return null;
    const y = s.y[best];
    return {
      ...pin,
      dataX: pin.snapX!,
      dataY: y,
      snapY: y,
      y2: y2At(y),
      label: s.label || undefined,
      spans: axisSpans(u),
    };
  }
  if (pin.snapX === undefined && pin.z === undefined) return { ...pin, y2: y2At(pin.dataY), spans: axisSpans(u) };
  const now = sample(u, at(pin.dataX, pin.dataY));
  const kept =
    now && (now.z === undefined) === (pin.z === undefined) && (now.snapX === undefined) === (pin.snapX === undefined);
  return kept ? now : null;
}

export type PointerOptions = {
  plot: RefObject<uPlot | null>;
  host: RefObject<HTMLDivElement | null>;
  interactive: boolean;
  wheel: "always" | "ctrl";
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
    wheel: o.wheel,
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
    keep: () => {
      const was = { ...view.current };
      return () => Object.assign(view.current, was);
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
