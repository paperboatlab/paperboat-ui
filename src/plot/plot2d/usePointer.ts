// Plot2D's pointer: a drag pans (or moves cursor A or B, when it starts on one), a click pins the point under it, a
// move hovers (the crosshair and the readout), and the wheel zooms about the pointer (Shift keeps x, Alt keeps y).
// The box zoom tool's drag is uPlot's own select box.
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { useEffect, useRef } from "react";
import type uPlot from "uplot";
import { nearestSample, nearXCursor, panXRange, panYRange, zoomRangeAround } from "../../scope/interact.ts";
import { sampleLayersHover, type Plot2DLayer } from "../layers2d.ts";
import { isLog } from "./axes.ts";
import type { HoverReadout, Plot2DInput, PlotAxes, ViewLimitsRef } from "./types.ts";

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
  return { dataX, dataY, y2, z, snapX, snapY, label };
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
};

type Drag = {
  kind: "pan" | "cursor";
  i?: number;
  x0: number;
  y0: number;
  xmin: number;
  xmax: number;
  ymin: number;
  ymax: number;
  y2min?: number;
  y2max?: number;
};

/** The plot's pointer handlers; the wheel is listened to on `host` (not passive, so it can keep the page still). */
export function usePlot2DPointer(o: PointerOptions) {
  const { plot, interactive, axes, hasY2, view } = o;
  const dragRef = useRef<Drag | null>(null);
  const clickStartRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const localPoint = (e: { clientX: number; clientY: number }) => {
    const u = plot.current!;
    const r = u.over.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    const u = plot.current;
    if (!interactive || !u || e.button !== 0 || e.ctrlKey || e.metaKey || !(e.target as Element).closest(".u-over"))
      return;
    const p = localPoint(e);
    const xmin = u.scales.x.min ?? 0,
      xmax = u.scales.x.max ?? 1;
    const ymin = u.scales.y.min ?? 0,
      ymax = u.scales.y.max ?? 1;
    const y2min = hasY2 ? (u.scales.y2?.min ?? 0) : undefined;
    const y2max = hasY2 ? (u.scales.y2?.max ?? 1) : undefined;
    const hitCursor = nearXCursor(u, o.cursors.current, p.x);
    if (hitCursor >= 0) {
      clickStartRef.current = null;
      dragRef.current = { kind: "cursor", i: hitCursor, x0: p.x, y0: p.y, xmin, xmax, ymin, ymax };
    } else if (o.tool.current === "zoom") {
      clickStartRef.current =
        p.x >= 0 && p.y >= 0 && p.x <= p.w && p.y <= p.h ? { x: p.x, y: p.y, moved: false } : null;
      return; // uPlot's select box draws the zoom rectangle
    } else {
      clickStartRef.current =
        p.x >= 0 && p.y >= 0 && p.x <= p.w && p.y <= p.h ? { x: p.x, y: p.y, moved: false } : null;
      dragRef.current = { kind: "pan", x0: p.x, y0: p.y, xmin, xmax, ymin, ymax, y2min, y2max };
    }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    e.stopPropagation();
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const u = plot.current;
    if (!interactive || !u) return;
    const d = dragRef.current;
    const over = u.over;
    if (!over) return;
    const r = over.getBoundingClientRect();
    const p = { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };

    if (clickStartRef.current && !clickStartRef.current.moved) {
      if (Math.hypot(p.x - clickStartRef.current.x, p.y - clickStartRef.current.y) > 4) {
        clickStartRef.current.moved = true;
      }
    }

    if (d?.kind === "pan" && (!clickStartRef.current || clickStartRef.current.moved)) {
      view.current.x = panXRange(d.xmin, d.xmax, p.x - d.x0, p.w, {
        log: isLog(axes?.xscale),
        reverse: axes?.xreversed,
      });
      view.current.y = panYRange(d.ymin, d.ymax, p.y - d.y0, p.h, {
        log: isLog(axes?.yscale),
        reverse: axes?.yreversed,
      });
      if (hasY2 && d.y2min !== undefined && d.y2max !== undefined) {
        view.current.y2 = panYRange(d.y2min, d.y2max, p.y - d.y0, p.h, {
          log: isLog(axes?.y2scale),
          reverse: axes?.y2reversed,
        });
      }
      u.redraw(true);
      o.emitView();
      return;
    }
    if (d?.kind === "cursor" && o.cursors.current) {
      const next: [number, number] = [...o.cursors.current];
      next[d.i!] = u.posToVal(p.x, "x");
      o.setCursors(next);
      u.redraw(false);
      return;
    }
    if (p.x < 0 || p.y < 0 || p.x > p.w || p.y > p.h) {
      if (o.hover.current) {
        o.hover.current = null;
        o.setHover(null);
        u.redraw(false);
      }
      return;
    }
    const nextHover = o.sample(u, p);
    o.hover.current = nextHover;
    o.setHover(nextHover);
    u.redraw(false);
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    dragRef.current = null;
    const cs = clickStartRef.current;
    clickStartRef.current = null;
    if ((e.currentTarget as Element).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as Element).releasePointerCapture(e.pointerId);
    }
    const u = plot.current;
    if (e.type !== "pointerup" || !interactive || !u || !cs || cs.moved) return;
    const p = localPoint(e);
    if (p.x < 0 || p.y < 0 || p.x > p.w || p.y > p.h) return;
    const nextPin = o.sample(u, p);
    if (!nextPin) return;
    o.pinned.current = nextPin;
    o.setPinned(nextPin);
    o.hover.current = nextPin;
    o.setHover(nextPin);
    u.redraw(false);
  };

  const onPointerLeave = () => {
    if (o.hover.current) {
      o.hover.current = null;
      o.setHover(null);
      plot.current?.redraw(false);
    }
  };

  useEffect(() => {
    const el = o.host.current;
    if (!interactive || !el) return;
    const onWheel = (e: WheelEvent) => {
      const u = plot.current;
      if (!u) return;
      e.preventDefault();
      const p = localPoint(e);
      const factor = e.deltaY > 0 ? 1.2 : 1 / 1.2;
      const [xmin, xmax] = [u.scales.x.min ?? 0, u.scales.x.max ?? 1];
      const [ymin, ymax] = [u.scales.y.min ?? 0, u.scales.y.max ?? 1];
      if (!e.shiftKey) {
        view.current.x = zoomRangeAround(xmin, xmax, u.posToVal(p.x, "x"), factor, isLog(axes?.xscale));
      }
      if (!e.altKey) {
        view.current.y = zoomRangeAround(ymin, ymax, u.posToVal(p.y, "y"), factor, isLog(axes?.yscale));
        if (hasY2) {
          const [y2min, y2max] = [u.scales.y2?.min ?? 0, u.scales.y2?.max ?? 1];
          view.current.y2 = zoomRangeAround(y2min, y2max, u.posToVal(p.y, "y2"), factor, isLog(axes?.y2scale));
        }
      }
      u.redraw(true);
      o.emitView();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [interactive, axes?.xscale, axes?.yscale, axes?.y2scale, hasY2]); // eslint-disable-line react-hooks/exhaustive-deps

  return { onPointerDown, onPointerMove, onPointerUp, onPointerLeave };
}
