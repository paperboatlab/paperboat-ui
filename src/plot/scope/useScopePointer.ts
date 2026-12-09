// The Scope's pointer, in time mode: a drag pans both axes (and freezes a live Scope), moves cursor 1 or 2 when it
// starts on one, or moves the trigger level when it starts on its handle at the right edge; Ctrl+wheel zooms time
// about the pointer (Shift+Ctrl, the value), and a plain wheel is left to scroll the Board. The box zoom tool's drag
// is uPlot's own select box.
import { type PointerEvent as ReactPointerEvent, type RefObject, useEffect, useRef } from "react";
import type uPlot from "uplot";
import type { ScopeDraws } from "./draw.ts";
import { nearXCursor, panXRange, panYRange, zoomRangeAround } from "../core/interact.ts";
import type { ScopeChannel, ScopeMode, ScopeSettings, ScopeTool } from "./types.ts";

/** The x and y the user zoomed or panned to; null follows the data. */
export type ScopeView = { x: [number, number] | null; y: [number, number] | null };

export type ScopePointerOptions = {
  plot: RefObject<uPlot | null>;
  host: RefObject<HTMLDivElement | null>;
  view: RefObject<ScopeView>;
  /** The window that follows a live run; a zoom while live sets it. */
  liveWindow: RefObject<number | undefined>;
  draws: RefObject<ScopeDraws>;
  mode: ScopeMode;
  tool: ScopeTool;
  lanes: number;
  logY: boolean;
  channels: readonly ScopeChannel[];
  scaleOf: (unit: string | undefined) => string;
  settings: ScopeSettings;
  set: (patch: Partial<ScopeSettings>) => void;
  cursors: [number, number] | null;
  setCursors: (c: [number, number]) => void;
  frozen: boolean;
  isFrozen: boolean;
  setFrozen: (f: boolean) => void;
};

type Drag = {
  kind: "pan" | "cursor" | "level";
  i?: number;
  x0: number;
  y0?: number;
  min: number;
  max: number;
  ymin?: number;
  ymax?: number;
};

/** The plot's pointer handlers; the wheel is listened to on `host` (not passive, so Ctrl+wheel keeps the page still). */
export function useScopePointer(o: ScopePointerOptions) {
  const { plot, view, mode, tool, lanes, channels, scaleOf, settings, cursors } = o;
  const drag = useRef<Drag | null>(null);
  const local = (e: { clientX: number; clientY: number }) => {
    const u = plot.current!;
    const r = u.over.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  };
  const onPointerDown = (e: ReactPointerEvent) => {
    const u = plot.current;
    if (!u || e.button !== 0 || e.ctrlKey || e.metaKey || mode !== "time" || !(e.target as Element).closest(".u-over"))
      return;
    const p = local(e);
    const min = u.scales.x.min ?? 0,
      max = u.scales.x.max ?? 1;
    const ymin = u.scales.y.min ?? 0,
      ymax = u.scales.y.max ?? 1;
    const near = nearXCursor(u, cursors, p.x);
    const trig = settings.trigger;
    if (near >= 0) drag.current = { kind: "cursor", i: near, x0: p.x, min, max };
    else if (
      trig &&
      p.x > p.w - 18 &&
      Math.abs(u.valToPos(trig.level, scaleOf(channels.find((c) => c.id === trig.source)?.unit)) - p.y) < 9
    )
      drag.current = { kind: "level", x0: p.y, min, max };
    else if (tool === "zoom")
      return; // Square cursor drag zoom: uPlot handler draws the zoom box
    else drag.current = { kind: "pan", x0: p.x, y0: p.y, min, max, ymin, ymax };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    e.stopPropagation(); // outside Arrange the Board must not start a drag of the cell
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const u = plot.current,
      d = drag.current;
    if (!u || !d) return;
    const p = local(e);
    if (d.kind === "pan") {
      // Both axes move with the pointer: a zoomed y view pans up and down too.
      view.current.x = panXRange(d.min, d.max, p.x - d.x0, p.w);
      if (lanes < 2) view.current.y = panYRange(d.ymin ?? 0, d.ymax ?? 0, p.y - (d.y0 ?? p.y), p.h, { log: o.logY });
      if (!o.frozen) o.setFrozen(true); // panning back in time freezes the Scope
      u.redraw(true);
    } else if (d.kind === "cursor" && cursors) {
      const next: [number, number] = [...cursors];
      next[d.i!] = u.posToVal(p.x, "x");
      o.setCursors(next);
    } else if (d.kind === "level" && settings.trigger) {
      const scale = scaleOf(channels.find((c) => c.id === settings.trigger!.source)?.unit);
      o.draws.current.trigger = { ...settings.trigger, level: u.posToVal(p.y, scale) };
      u.redraw(false);
    }
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    const trigger = o.draws.current.trigger;
    if (d?.kind === "level" && trigger) o.set({ trigger: { ...trigger, level: +trigger.level.toPrecision(4) } });
  };
  useEffect(() => {
    const el = o.host.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      const u = plot.current;
      if (!u || !(e.ctrlKey || e.metaKey) || mode === "xy") return; // a plain wheel scrolls the Board
      e.preventDefault();
      const p = local(e);
      const f = e.deltaY > 0 ? 1.25 : 0.8;
      if (e.shiftKey && lanes < 2) {
        const at = u.posToVal(p.y, "y"),
          [a, b] = [u.scales.y.min ?? 0, u.scales.y.max ?? 1];
        view.current.y = zoomRangeAround(a, b, at, f, o.logY);
      } else {
        const at = u.posToVal(p.x, "x"),
          [a, b] = [u.scales.x.min ?? 0, u.scales.x.max ?? 1];
        view.current.x = zoomRangeAround(a, b, at, f);
        if (!o.isFrozen) o.liveWindow.current = view.current.x[1] - view.current.x[0]; // zooming while live keeps following, with the new window
      }
      u.redraw(true);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  return { onPointerDown, onPointerMove, onPointerUp };
}
