// The main view keeps its width: in a window too narrow for every open side panel beside the app's
// main view (Julix's script, Simplicial's flow, Articula's stage), the panels fold to their slim bars, the one opened
// last staying open while it fits, then the others in the order they were opened, each while it still fits; no panel
// ever covers another. A folded panel opened again (its slim bar, its key, the Panels key) docks if it fits, folding the
// ones opened before it, and otherwise covers the main view as an overlay rather than squeezing it; a click in the main
// view or Esc puts it back. Nothing changes in a window wide enough for everything.
//
// It works over the app's own panel state, as focus mode does: the app keeps which panels the user hid (`hidden`) and
// the hook only derives what fits; it never writes a fold into that state, so the layout the user chose comes back
// as soon as the window is wide enough for it. Bottom panels take no width and aren't in `panels`: they pass through.
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { PanelsHidden } from "./focusMode.ts";
import { pageZoom } from "./scale.ts";

/** A hidden side panel's slim bar (ui.css `.panel.side.hidden`). */
export const SLIM_WIDTH = 38;
/** A side panel's card edges, outside its width (1 px each side). */
const EDGES = 2;

/**
 * The open side panels that fold. `room` is what the main view and the side panels share (their slim bars too);
 * `panels` is each side panel's open width; `order` the panels by when they were opened, the last opened last.
 * From the last opened back, a panel stays docked while the main view keeps `main` beside it and those kept before it.
 * Each card's edges (1 px each side) count besides its width, folded or open.
 */
export function fitPanels({ room, main, panels, hidden, order, slim = SLIM_WIDTH }: {
  room: number;
  main: number;
  panels: Record<string, number>;
  hidden: PanelsHidden;
  order: readonly string[];
  slim?: number;
}): Set<string> {
  const ids = Object.keys(panels);
  const open = [...order.filter((id) => ids.includes(id)), ...ids.filter((id) => !order.includes(id))].filter((id) => !hidden[id]);
  let need = main + ids.length * (slim + EDGES);
  const folded = new Set<string>();
  for (const id of [...open].reverse()) {
    const more = Math.max(0, panels[id] - slim);
    if (need + more <= room) need += more;
    else folded.add(id);
  }
  return folded;
}

/** The order the panels were opened in, the last opened last: those opened just now (shown in `now`, hidden in
 *  `was`) move to the end, keeping their order among themselves. */
export const openedOrder = (order: readonly string[], was: PanelsHidden, now: PanelsHidden): string[] => {
  const opened = order.filter((id) => was[id] === true && now[id] === false);
  return opened.length ? [...order.filter((id) => !opened.includes(id)), ...opened] : [...order];
};

/** The window's width in the page's pixels (the interface scale is a zoom on the page). */
function useWindowWidth() {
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
 * own state, with the folded panels collapsed too) and `overlay` (the folded panel shown over the main view), and
 * sends every show or hide of a side panel through `set` or `toggle` (its hide key and slim bar, Ctrl B, the Panels
 * key, the View menu) so a folded panel opens as it can. Panels not in `panels` pass `set` straight to `onHidden`.
 */
export function usePanelFit({ hidden, onHidden, panels, main, fixed, width: given }: {
  /** The user's panels, true while collapsed (the app's own state, as for focus mode). */
  hidden: PanelsHidden;
  /** Set it (one panel shown or hidden by the user). */
  onHidden: (next: PanelsHidden) => void;
  /** The side panels that share the row with the main view: each one's open width, in the order they count as
   *  opened when none has been yet (the one to keep longest last). */
  panels: Record<string, number>;
  /** The main view's minimum width. */
  main: number;
  /** What else the row takes from the window's width (the rail, the gutters, the bay's edges), or a function of the
   *  window's width (a rail that becomes a bottom bar below 860 px takes none there). */
  fixed: number | ((width: number) => number);
  /** The window's width; measured when left out (tests and stories pass one). */
  width?: number;
}) {
  const measured = useWindowWidth();
  const width = given ?? measured;
  const room = width - (typeof fixed === "function" ? fixed(width) : fixed);
  // when each panel was opened: kept across renders, moved on as the user's state changes (also by focus mode)
  const order = useRef<string[]>(Object.keys(panels));
  const was = useRef(hidden);
  if (was.current !== hidden) { order.current = openedOrder(order.current, was.current, hidden); was.current = hidden; }
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [over, setOver] = useState<string | null>(null);
  const folded = fitPanels({ room, main, panels, hidden, order: order.current });
  const overlay = over !== null && folded.has(over) ? over : null;
  // the overlay docked (the window widened) or was hidden another way: it is over
  useEffect(() => { if (over !== null && !folded.has(over)) setOver(null); });

  const latest = useRef({ hidden, onHidden, panels, overlay, folded });
  latest.current = { hidden, onHidden, panels, overlay, folded };
  const set = useCallback((id: string, hide: boolean) => {
    const l = latest.current;
    if (!(id in l.panels)) { if (!!l.hidden[id] !== hide) l.onHidden({ ...l.hidden, [id]: hide }); return; }
    if (hide) {
      if (l.overlay === id) { setOver(null); return; }   // the overlay goes back to its slim bar; the layout keeps it open
      if (!l.hidden[id]) l.onHidden({ ...l.hidden, [id]: true });
      return;
    }
    // shown: the last opened now; it docks if it fits, else covers the main view
    if (l.hidden[id]) l.onHidden({ ...l.hidden, [id]: false });
    else { order.current = [...order.current.filter((x) => x !== id), id]; bump(); }
    setOver(id);
  }, []);
  const isShown = (id: string) => !hidden[id] && (!folded.has(id) || overlay === id);
  const toggle = useCallback((id: string) => set(id, isShownNow(latest.current, id)), [set]);
  const shownHidden: PanelsHidden = { ...hidden };
  for (const id of folded) shownHidden[id] = true;
  return { hidden: shownHidden, overlay, folded, set, toggle, shown: isShown };
}

const isShownNow = (l: { hidden: PanelsHidden; folded: Set<string>; overlay: string | null }, id: string) =>
  !l.hidden[id] && (!l.folded.has(id) || l.overlay === id);
