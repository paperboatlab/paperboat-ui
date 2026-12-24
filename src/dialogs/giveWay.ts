// What floats over the page stays clear of the toasts, so that none ever lies over a key: a dialog, the file preview,
// the hub's files, the Console. The toasts keep their corner (Toasts.tsx). Where they would lie over one of these, those
// that don't fit under it wait, and for the one that always shows it gets lower: its head stays where it is and what it
// holds scrolls. One with nothing to scroll in it, a question with its keys, moves up before that.
import { useLayoutEffect, type RefObject } from "react";
import { pageZoom } from "../theme/scale.ts";

const GAP = 10; // between a toast and what is over it, as between two toasts (--toast-gap)
const MARGIN = 8; // from the window's edge
const USUAL = 64; // a toast with a line under its title: how many have room is told by it, whatever each of them holds

type Edges = { left: number; right: number; top: number; bottom: number };

/** The height under `box` for the toasts of `corner`, or undefined where they don't meet: they stand beside it, or not
 *  at the window's foot. Below zero when it reaches lower than they do. */
export const roomUnder = (box: Edges, corner: Edges): number | undefined =>
  box.right + GAP <= corner.left || box.left - GAP >= corner.right || corner.bottom < (box.top + box.bottom) / 2
    ? undefined
    : corner.bottom - box.bottom - GAP;

/** How many toasts show where they have this height: one at least. */
export const toastsIn = (room: number): number => Math.max(1, Math.floor((room + GAP) / (USUAL + GAP)));

type Surface = { el: HTMLElement; undo?: () => void };
const surfaces = new Set<Surface>();
const listeners = new Set<() => void>();
let changes = 0;
const changed = () => {
  changes++;
  for (const f of listeners) f();
};
// one that opens lower or grows (a list that loads), and the window's size
let sizes: ResizeObserver | undefined;

/** For the toasts: told when a surface opens, closes or changes its size. */
export function onSurfaces(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("resize", changed);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener("resize", changed);
  };
}
/** A number that is another one after each change `onSurfaces` tells of. */
export const surfacesNow = (): number => changes;

/** While `open`, `ref`'s box (its edges the surface's own) stays clear of the toasts. */
export function useGivesWay(ref: RefObject<HTMLElement | null>, open = true) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const surface: Surface = { el };
    surfaces.add(surface);
    if (typeof ResizeObserver !== "undefined") sizes ??= new ResizeObserver(changed);
    sizes?.observe(el);
    changed();
    return () => {
      surfaces.delete(surface);
      sizes?.unobserve(el);
      surface.undo?.();
      changed();
    };
  }, [ref, open]);
}

/** The zoom an element is drawn at: its rect is in the screen's pixels, its styles in its own. */
export const zoomOf = (el: HTMLElement) =>
  (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || pageZoom();

/** Makes `el` end at `foot` (screen pixels), its head where it is, or higher when nothing in it scrolls. */
function lower(el: HTMLElement, foot: number): () => void {
  const s = el.style,
    before: Partial<Record<"maxHeight" | "alignSelf" | "marginTop" | "top", string>> = {},
    css = getComputedStyle(el),
    z = zoomOf(el),
    was = el.getBoundingClientRect(),
    scrolls = () => el.scrollHeight > el.clientHeight + 1,
    scrolled = scrolls(),
    px = (...of: string[]) => of.reduce((sum, v) => sum + (parseFloat(v) || 0), 0),
    edges =
      css.boxSizing === "border-box"
        ? 0
        : px(css.paddingTop, css.paddingBottom, css.borderTopWidth, css.borderBottomWidth);
  const set = (what: keyof typeof before, value: string) => {
    before[what] ??= s[what];
    s[what] = value;
  };
  const end = (from: number) => set("maxHeight", `${Math.max(0, (foot - from) / z - edges)}px`);
  let head = was.top;
  end(head);
  if (!scrolled && scrolls()) {
    head = Math.min(head, Math.max(MARGIN, foot - was.height));
    end(head);
  }
  const off = () => (head - el.getBoundingClientRect().top) / z;
  if (Math.abs(off()) > 0.5) {
    // centred on its scrim, or in the window by its `top`: the edge it is centred by moves with its height
    if (css.position === "fixed" || css.position === "absolute") set("top", `${px(css.top) + off()}px`);
    else {
      set("alignSelf", "start");
      set("marginTop", "0px");
      set("marginTop", `${off()}px`);
    }
  }
  return () => Object.assign(s, before);
}

/** Has every surface stay clear of the toasts in `stack` (its place, whatever it holds), `height` high in all, and
 *  says how many of them have room: called as they or the surfaces change, before the page is drawn. */
export function giveWay(stack: HTMLElement, height: number): number {
  let shown = Number.POSITIVE_INFINITY;
  const corner = stack.getBoundingClientRect();
  for (const surface of surfaces) {
    surface.undo?.(); // measured as it is without toasts
    surface.undo = undefined;
    if (!corner.width) continue; // nothing is laid out (a test's page)
    const room = roomUnder(surface.el.getBoundingClientRect(), corner);
    if (room === undefined) continue;
    shown = Math.min(shown, toastsIn(room));
    if (height && height > room) surface.undo = lower(surface.el, corner.bottom - height - GAP);
  }
  return shown;
}
