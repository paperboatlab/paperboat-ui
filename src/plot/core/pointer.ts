// The pointer every 2D plot shares (Plot2D, ResultsPlot and the Scope on it): a drag pans x and every y scale (or moves
// cursor A or B, when it starts on one), a click pins the point under it, a double-click goes Home, a move hovers (the
// crosshair and the readout), and the wheel zooms about the pointer (Shift keeps x, Alt keeps y). On an instrument's screen (the Scope)
// only Ctrl+wheel zooms, time alone (Shift+Ctrl, the value alone): a plain wheel scrolls the board. The box zoom tool's drag is
// uPlot's own select box (`cursorBind`). A plot says which y scales it has and where a pan or zoom goes; it keeps its
// own view.
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { useEffect, useRef } from "react";
import type uPlot from "uplot";
import { nearXCursor, panXRange, panYRange, zoomRangeAround } from "./interact.ts";
import { scaleOf } from "./zoom.ts";

export type Range = [number, number];

/** A scale the pointer moves: its key in uPlot, and how it is drawn. */
export type PointerScale = { key: string; log?: boolean; reverse?: boolean };

export type PlotPointerOptions<H> = {
  plot: RefObject<uPlot | null>;
  host: RefObject<HTMLDivElement | null>;
  interactive: boolean;
  /** The x scale's drawing, and the y scales a pan or a wheel zoom moves (none: only x moves). */
  x?: Omit<PointerScale, "key">;
  yScales: () => readonly PointerScale[];
  /** Where a pan or zoom goes: the x range, a y scale's range. */
  setX: (r: Range) => void;
  setY: (key: string, r: Range) => void;
  /** The wheel zooms always, or only with Ctrl (a plot in a page that scrolls: the wheel is the page's); on a screen,
   * Ctrl+wheel zooms time and Shift+Ctrl+wheel the value. */
  wheel?: "always" | "ctrl" | "screen";
  /** Where a wheel's x zoom goes, when not `setX` (a screen following a live run takes it as its window). */
  setWheelX?: (r: Range) => void;
  tool: RefObject<"pan" | "zoom">;
  cursors: RefObject<[number, number] | null>;
  setCursors: (c: [number, number]) => void;
  hover: RefObject<H | null>;
  setHover: (h: H | null) => void;
  /** A click pins the point under it; without, a click does nothing more. */
  pinned?: RefObject<H | null>;
  setPinned?: (h: H) => void;
  /** The point at `p` (pixels in the plot), as the plot reads it; null for none. */
  sample: (u: uPlot, p: { x: number; y: number }) => H | null;
  /** The view moved (a pan, a zoom): the plot tells its listeners. */
  onView: () => void;
  /** A double-click in the plot: back to the full view. */
  onHome: () => void;
};

type Drag = {
  kind: "pan" | "cursor";
  i?: number;
  /** Where the drag began on the page, not in the plot: the plot's frame moves when a label gets longer. */
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** The screen's pixels in one of the plot's, for the pointer's way since then. */
  k: number;
  x: Range;
  y: Record<string, Range>;
};

/** The plot's pointer handlers; the wheel is listened to on `host` (not passive, so it can keep the page still). */
export function usePlotPointer<H>(o: PlotPointerOptions<H>) {
  const { plot, interactive } = o;
  const drag = useRef<Drag | null>(null);
  const clickStart = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  /** Where the button is down, and whether this press and the one before it were drags: two quick drags from one spot
   * are a double-click to the browser, and must not undo themselves. */
  const press = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef<[boolean, boolean]>([false, false]);
  const latest = useRef(o);
  latest.current = o;

  /** The pointer's place in the plot and the plot's size, in the plot's own pixels. */
  const local = (e: { clientX: number; clientY: number }) => {
    const over = plot.current!.over;
    const r = over.getBoundingClientRect();
    const k = scaleOf(over);
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k, w: r.width / k, h: r.height / k, k };
  };
  const rangeOf = (u: uPlot, key: string): Range => [u.scales[key]?.min ?? 0, u.scales[key]?.max ?? 1];

  const onPointerDown = (e: ReactPointerEvent) => {
    const u = plot.current;
    if (!interactive || !u || e.button !== 0 || !(e.target as Element).closest(".u-over")) return;
    press.current = { x: e.clientX, y: e.clientY };
    dragged.current = [dragged.current[1], false];
    if (e.ctrlKey || e.metaKey) return; // uPlot's select box, whatever the tool
    const p = local(e);
    const inside = p.x >= 0 && p.y >= 0 && p.x <= p.w && p.y <= p.h;
    const hit = nearXCursor(u, o.cursors.current, p.x);
    const y = Object.fromEntries(o.yScales().map((s) => [s.key, rangeOf(u, s.key)]));
    if (hit >= 0) {
      clickStart.current = null;
      drag.current = {
        kind: "cursor",
        i: hit,
        cx: e.clientX,
        cy: e.clientY,
        w: p.w,
        h: p.h,
        k: p.k,
        x: rangeOf(u, "x"),
        y,
      };
    } else {
      clickStart.current = inside ? { x: p.x, y: p.y, moved: false } : null;
      if (o.tool.current === "zoom") return; // uPlot's select box draws the zoom rectangle
      drag.current = { kind: "pan", cx: e.clientX, cy: e.clientY, w: p.w, h: p.h, k: p.k, x: rangeOf(u, "x"), y };
    }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    e.stopPropagation(); // a plot on a board or canvas: the drag is the plot's, not the cell's
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const u = plot.current;
    if (!interactive || !u?.over) return;
    const d = drag.current;
    const p = local(e);
    const cs = clickStart.current;
    if (cs && !cs.moved && Math.hypot(p.x - cs.x, p.y - cs.y) > 4) cs.moved = true;
    const down = press.current;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) dragged.current[1] = true;

    if (d?.kind === "pan" && (!cs || cs.moved)) {
      o.setX(panXRange(d.x[0], d.x[1], (e.clientX - d.cx) / d.k, d.w, o.x));
      for (const s of o.yScales()) {
        const r = d.y[s.key];
        if (r) o.setY(s.key, panYRange(r[0], r[1], (e.clientY - d.cy) / d.k, d.h, s));
      }
      u.redraw(true);
      o.onView();
      return;
    }
    if (d?.kind === "cursor" && o.cursors.current) {
      const next: [number, number] = [...o.cursors.current];
      next[d.i!] = u.posToVal(p.x, "x");
      o.setCursors(next);
      o.cursors.current = next; // the redraw reads it now, the state comes later
      u.redraw(false);
      return;
    }
    const outside = p.x < 0 || p.y < 0 || p.x > p.w || p.y > p.h;
    if (outside) {
      if (o.hover.current) {
        o.hover.current = null;
        o.setHover(null);
        u.redraw(false);
      }
      return;
    }
    const next = o.sample(u, p);
    o.hover.current = next;
    o.setHover(next);
    u.redraw(false);
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    drag.current = null;
    press.current = null;
    const cs = clickStart.current;
    clickStart.current = null;
    if ((e.currentTarget as Element).hasPointerCapture(e.pointerId))
      (e.currentTarget as Element).releasePointerCapture(e.pointerId);
    const u = plot.current;
    if (e.type !== "pointerup" || !interactive || !u || !cs || cs.moved || !o.pinned || !o.setPinned) return;
    const p = local(e);
    if (p.x < 0 || p.y < 0 || p.x > p.w || p.y > p.h) return;
    const pin = o.sample(u, p);
    if (!pin) return;
    o.pinned.current = pin;
    o.setPinned(pin);
    o.hover.current = pin;
    o.setHover(pin);
    u.redraw(false);
  };

  // Heard here and not on uPlot's plot area: a drag's pointer capture sends the click and the double-click to the host.
  const onDoubleClick = (e: { clientX: number; clientY: number; button: number }) => {
    if (!interactive || !plot.current || e.button !== 0 || dragged.current.some(Boolean)) return;
    const p = local(e);
    if (p.x >= 0 && p.y >= 0 && p.x <= p.w && p.y <= p.h) o.onHome();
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
      const c = latest.current;
      if (!u || ((c.wheel === "ctrl" || c.wheel === "screen") && !(e.ctrlKey || e.metaKey))) return;
      e.preventDefault();
      const p = local(e);
      const screen = c.wheel === "screen";
      const factor = screen ? (e.deltaY > 0 ? 1.25 : 0.8) : e.deltaY > 0 ? 1.2 : 1 / 1.2;
      if (!e.shiftKey) {
        const [a, b] = rangeOf(u, "x");
        (c.setWheelX ?? c.setX)(zoomRangeAround(a, b, u.posToVal(p.x, "x"), factor, c.x?.log));
      }
      if (!e.altKey && (!screen || e.shiftKey))
        for (const s of c.yScales()) {
          const [a, b] = rangeOf(u, s.key);
          c.setY(s.key, zoomRangeAround(a, b, u.posToVal(p.y, s.key), factor, s.log));
        }
      u.redraw(true);
      c.onView();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [interactive]); // eslint-disable-line react-hooks/exhaustive-deps -- the options are read through `latest`

  return { onPointerDown, onPointerMove, onPointerUp, onPointerLeave, onDoubleClick };
}
