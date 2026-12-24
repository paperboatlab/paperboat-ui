// The main view keeps its width: in a window too narrow for every open side panel beside the app's
// main view (Julix's script, Simplicial's flow, Articula's stage), the panels fold to their slim bars, the one opened
// last staying open while it fits, then the others in the order they were opened, each while it still fits; no panel
// ever covers another. A folded panel opened again (its slim bar, its key, the Panels key) docks if it fits, folding the
// ones opened before it, and otherwise covers the main view as an overlay rather than squeezing it. A look, not a change:
// a click in the main view, Esc or its key again (`fold`, `toggle`) puts it back as the user had it (a panel they had
// hidden stays hidden), while its hide key (`set(id, true)`) hides it. Nothing changes in a window wide enough for everything.
//
// It works over the app's own panel state, as focus mode does: the app keeps which panels the user hid (`hidden`) and
// the hook only derives what fits; it never writes a fold into that state, so the layout the user chose comes back
// as soon as the window is wide enough for it. Bottom panels take no width and aren't in `panels`: they pass through.
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { PanelsHidden } from "./focusMode.ts";
import { pageZoom } from "../theme/scale.ts";

/** A hidden side panel's slim bar (ui.css `.panel.side.hidden`; the apps size boxes border-box, edges included). */
export const SLIM_WIDTH = 38;
/** Below this window width a Rail or a PageRail is a tab bar under the pages (ui.css), beside them above it. */
export const RAIL_BREAK = 860;
/** The gutter round the app's parts (tokens.css `--gutter`). */
const GUTTER = 14;

/** A side panel lies over the main view now (usePanelFit's overlay): Esc is its first, to fold it, before the main
 *  view's own Esc (the kit's canvas keys, an app's editor). */
export const panelOverlayOpen = () =>
  typeof document !== "undefined" && !!document.querySelector(".panel.side.overlay");

/**
 * The open side panels that fold. `room` is what the main view and the side panels share (their slim bars too);
 * `panels` is each side panel's open width; `order` the panels by when they were opened, the last opened last.
 * From the last opened back, a panel stays docked while the main view keeps `main` beside it and those kept before it.
 * `floats` names the panels that lie over another while that one is docked (Articula's Variables sheet over Simulate):
 * such a panel then needs no room of its own, and once the one under it folds or is hidden, it needs its own as any other.
 */
export function fitPanels({
  room,
  main,
  panels,
  hidden,
  order,
  floats = {},
  slim = SLIM_WIDTH,
}: {
  room: number;
  main: number;
  panels: Record<string, number>;
  hidden: PanelsHidden;
  order: readonly string[];
  floats?: Record<string, string>;
  slim?: number;
}): Set<string> {
  const ids = Object.keys(panels);
  const open = [...order.filter((id) => ids.includes(id)), ...ids.filter((id) => !order.includes(id))].filter(
    (id) => !hidden[id],
  );
  // a floating panel over a docked one takes no room; each pass gives the floats whose panel is folded or hidden their
  // own, which only folds more, so it settles in a pass per float at most
  const fit = (own: Set<string>) => {
    let need = main + ids.length * slim;
    const folded = new Set<string>();
    for (const id of [...open].reverse()) {
      const more = id in floats && !own.has(id) ? 0 : Math.max(0, panels[id] - slim);
      if (need + more <= room) need += more;
      else folded.add(id);
    }
    return folded;
  };
  const own = new Set<string>();
  for (;;) {
    const folded = fit(own);
    const more = open.filter(
      (id) => id in floats && !own.has(id) && floats[id] in panels && (!!hidden[floats[id]] || folded.has(floats[id])),
    );
    if (!more.length) return folded;
    for (const id of more) own.add(id);
  }
}

/**
 * The widest panel `id` can be before the window folds a panel for it, as `fitPanels` counts them: `room` less the main
 * view's minimum and what the other panels take (an open one its width; a folded or hidden one its slim bar, as does one
 * lying over a docked panel). None for a panel that takes no room of its own now: the row doesn't limit its drag.
 */
export function widestFit({
  id,
  folded,
  room,
  main,
  panels,
  hidden,
  floats = {},
  slim = SLIM_WIDTH,
}: Omit<Parameters<typeof fitPanels>[0], "order"> & { id: string; folded: Set<string> }): number | undefined {
  const off = (p: string) => !!hidden[p] || folded.has(p);
  const docked = (p: string) => !off(p) && !(p in floats && floats[p] in panels && !off(floats[p]));
  if (!(id in panels) || !docked(id)) return undefined;
  return Object.keys(panels).reduce(
    (left, p) => (p === id ? left : left - (docked(p) ? Math.max(slim, panels[p]) : slim)),
    room - main,
  );
}

/** The order the panels were opened in, the last opened last: those opened just now (shown in `now`, hidden in
 *  `was`) move to the end, keeping their order among themselves. */
export const openedOrder = (order: readonly string[], was: PanelsHidden, now: PanelsHidden): string[] => {
  const all = [...order, ...Object.keys(now).filter((id) => !order.includes(id))]; // a panel the app gained (a mode's)
  const opened = all.filter((id) => was[id] === true && now[id] === false);
  return opened.length ? [...all.filter((id) => !opened.includes(id)), ...opened] : all;
};

/** The window's width in the page's pixels (the interface scale is a zoom on the page). */
export function useWindowWidth() {
  const read = () => (typeof window === "undefined" ? Infinity : window.innerWidth / pageZoom());
  const [width, setWidth] = useState(read);
  useEffect(() => {
    const on = () => setWidth(read());
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return width;
}

/**
 * Fits the app's side panels to the window. The app renders its panels from what it returns: `hidden` (the user's
 * own state, with the folded panels collapsed too) and `overlay` (the folded panel shown over the main view, its Panel's
 * `onFold` calling `fold`; `panel(id)` gives these as a Panel's props, and `roomWidth`, where a drag of its edge stops
 * so it folds no other panel), and sends every show or hide of a side panel through `set` or `toggle` (its hide key and
 * slim bar, Ctrl B, the Panels key, the View menu) so a folded panel opens as it can. Panels not in `panels` pass `set`
 * straight to `onHidden`.
 */
export function usePanelFit({
  hidden,
  onHidden,
  panels,
  main,
  fixed,
  rail,
  floats,
  width: given,
}: {
  /** The user's panels, true while collapsed (the app's own state, as for focus mode). */
  hidden: PanelsHidden;
  /** Set it (one panel shown or hidden by the user). */
  onHidden: (next: PanelsHidden) => void;
  /** The side panels that share the row with the main view: each one's open width, in the order they count as
   *  opened when none has been yet (the one to keep longest last). */
  panels: Record<string, number>;
  /** The main view's minimum width. */
  main: number;
  /** What else the row takes from the window's width (the gutters, the bay's edges), or a function of the window's
   *  width. */
  fixed: number | ((width: number) => number);
  /** The width at the row's left of the app's Rail or PageRail (52, 208; a gutter while a page rail steps aside):
   *  below RAIL_BREAK the rail is a bar under the pages, and the row loses a gutter there instead. */
  rail?: number;
  /** The panels that lie over another while it is docked (`fitPanels`), each with the one it lies over. */
  floats?: Record<string, string>;
  /** The window's width; measured when left out (tests and stories pass one). */
  width?: number;
}) {
  const measured = useWindowWidth();
  const width = given ?? measured;
  const room =
    width -
    (typeof fixed === "function" ? fixed(width) : fixed) -
    (rail === undefined ? 0 : width > RAIL_BREAK ? rail : GUTTER);
  // when each panel was opened: kept across renders, moved on as the user's state changes (also by focus mode)
  const order = useRef<string[]>(Object.keys(panels));
  const was = useRef(hidden);
  if (was.current !== hidden) {
    order.current = openedOrder(order.current, was.current, hidden);
    was.current = hidden;
  }
  for (const id of Object.keys(panels)) if (!order.current.includes(id)) order.current.push(id);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  // the panel opened while folded, whether the user had hidden it before (a fold hides it again), and the open order
  // before it: a look put away leaves the order as it was, so it doesn't change which panel the window keeps
  const [over, setOver] = useState<{ id: string; was: boolean; order: string[] } | null>(null);
  const folded = fitPanels({ room, main, panels, hidden, order: order.current, floats });
  const overlay = over !== null && folded.has(over.id) ? over.id : null;
  // the overlay docked (the window widened: the user keeps it open, and it counts as opened last) or was hidden another
  // way: it is over
  useEffect(() => {
    if (over !== null && !folded.has(over.id)) setOver(null);
  });

  const latest = useRef({ hidden, onHidden, panels, overlay, over, folded });
  latest.current = { hidden, onHidden, panels, overlay, over, folded };
  const set = useCallback((id: string, hide: boolean) => {
    const l = latest.current;
    if (!(id in l.panels)) {
      if (!!l.hidden[id] !== hide) l.onHidden({ ...l.hidden, [id]: hide });
      return;
    }
    if (hide) {
      if (l.overlay === id && l.over) {
        order.current = l.over.order;
        setOver(null);
      }
      if (!l.hidden[id]) l.onHidden({ ...l.hidden, [id]: true });
      return;
    }
    // shown: the last opened now; it docks if it fits, else covers the main view
    const before = [...order.current];
    if (l.hidden[id]) l.onHidden({ ...l.hidden, [id]: false });
    else {
      order.current = [...order.current.filter((x) => x !== id), id];
      bump();
    }
    setOver({ id, was: !!l.hidden[id], order: l.overlay !== null && l.over ? l.over.order : before });
  }, []);
  // the overlay put away (Esc, a click in the main view): back to its slim bar, and hidden again if the user had hidden it
  const fold = useCallback((id: string) => {
    const l = latest.current;
    if (l.overlay !== id || !l.over) return;
    order.current = l.over.order;
    setOver(null);
    if (l.over.was && !l.hidden[id]) l.onHidden({ ...l.hidden, [id]: true });
  }, []);
  const isShown = (id: string) => !hidden[id] && (!folded.has(id) || overlay === id);
  // the same key again puts a look away as Esc does; otherwise it shows or hides; `hide` given, it is `set`
  const toggle = useCallback(
    (id: string, hide?: boolean) =>
      hide !== undefined
        ? set(id, hide)
        : latest.current.overlay === id
          ? fold(id)
          : set(id, isShownNow(latest.current, id)),
    [set, fold],
  );
  const shownHidden: PanelsHidden = { ...hidden };
  for (const id of folded) shownHidden[id] = true;
  /** A side Panel's props from the fit, to spread on it: `<Panel {...fit.panel("l")} …>`. */
  const panel = (id: string) => ({
    hidden: !!shownHidden[id],
    overlay: overlay === id,
    onFold: () => fold(id),
    onHidden: (h: boolean) => set(id, h),
    roomWidth: widestFit({ id, folded, room, main, panels, hidden, floats }),
  });
  return { hidden: shownHidden, overlay, folded, set, toggle, fold, shown: isShown, panel };
}

const isShownNow = (l: { hidden: PanelsHidden; folded: Set<string>; overlay: string | null }, id: string) =>
  !l.hidden[id] && (!l.folded.has(id) || l.overlay === id);
