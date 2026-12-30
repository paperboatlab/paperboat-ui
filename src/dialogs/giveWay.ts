// What floats over the page stays clear of the toasts, so that none ever lies over a key: a dialog, the file preview,
// the hub's files, the Console. The toasts keep their corner (Toasts.tsx). Where they would lie over one of these, those
// that don't fit under it wait, and for the one that always shows it gets lower: its head stays where it is and what it
// holds scrolls. One with nothing to scroll in it, a question with its keys, moves up before that.
// How high a toast may be is told here too: high enough for its words, up to 40 % of the window, and no higher than the
// room there is, under what it would lie over or else under the bar; the words then scroll in it. The long ones share
// that room, the short ones stay as they are. No surface gives way to more than a long one's first lines and its keys.
import { useLayoutEffect, type RefObject } from "react";
import { pageZoom } from "../theme/scale.ts";

const GAP = 10; // between a toast and what is over it, as between two toasts (--toast-gap)
const MARGIN = 8; // from the window's edge
const USUAL = 64; // a toast with a line under its title: how many have room is told by it, whatever each of them holds
const LEAST = 120; // a long one with its first lines, Learn more and a row of keys: what a surface gives way to
const TALL = 0.4; // of the window's height: no toast is higher

type Edges = { left: number; right: number; top: number; bottom: number };

/** The height under `box` for the toasts of `corner`, or undefined where they don't meet: they stand beside it, or not
 *  at the window's foot. Below zero when it reaches lower than they do. */
export const roomUnder = (box: Edges, corner: Edges): number | undefined =>
  box.right + GAP <= corner.left || box.left - GAP >= corner.right || corner.bottom < (box.top + box.bottom) / 2
    ? undefined
    : corner.bottom - box.bottom - GAP;

/** How many toasts show where they have this height: one at least. */
export const toastsIn = (room: number): number => Math.max(1, Math.floor((room + GAP) / (USUAL + GAP)));

/** The height none of these toasts may pass (`wants`: each one's with all its words in view) to have this room
 *  together: the long ones share what the short ones leave, and none is higher than `tall`. */
export function toastHeight(wants: number[], room: number, tall: number): number {
  const by = wants.map((w) => Math.min(w, tall)).sort((a, b) => a - b);
  let left = room - GAP * (by.length - 1);
  for (const [i, want] of by.entries()) {
    const share = left / (by.length - i);
    if (want > share) return share;
    left -= want;
  }
  return tall;
}

type Surface = { el: HTMLElement; undo?: () => void };
const surfaces = new Set<Surface>();
const listeners = new Set<() => void>();
let changes = 0;
const changed = () => {
  changes++;
  for (const f of listeners) f();
};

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
    // one that opens lower or grows (a list that loads)
    const sizes = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(changed);
    sizes?.observe(el);
    changed();
    return () => {
      surfaces.delete(surface);
      sizes?.disconnect();
      surface.undo?.();
      changed();
    };
  }, [ref, open]);
}

/** The zoom an element is drawn at: its rect is in the screen's pixels, its styles in its own. */
export const zoomOf = (el: HTMLElement) =>
  (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || pageZoom();

/** The styles of a surface that `lower` holds for a while. */
type Held = "maxHeight" | "alignSelf" | "marginTop" | "top" | "bottom";

/** Makes `el` end at `foot` (screen pixels), its head where it is, or higher when nothing in it scrolls. */
function lower(el: HTMLElement, foot: number): () => void {
  const s = el.style,
    before: Partial<Record<Held, string>> = {},
    mine: Partial<Record<Held, string>> = {},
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
  const set = (what: Held, value: string) => {
    before[what] ??= s[what];
    s[what] = value;
    mine[what] = s[what];
  };
  // held by its foot (a floating window as it first opens): the foot comes up, and its height alone keeps its head
  const byFoot = css.position === "fixed" && !!s.bottom;
  if (byFoot) set("bottom", `${(window.innerHeight - foot) / z}px`);
  const end = (from: number) => set("maxHeight", `${Math.max(0, (foot - from) / z - edges)}px`);
  let head = was.top;
  end(head);
  if (!scrolled && scrolls()) {
    head = Math.min(head, Math.max(MARGIN, foot - was.height));
    end(head);
  }
  const off = () => (head - el.getBoundingClientRect().top) / z;
  if (!byFoot && Math.abs(off()) > 0.5) {
    // centred on its scrim, or in the window by its `top`: the edge it is centred by moves with its height
    if (css.position === "fixed" || css.position === "absolute") set("top", `${px(css.top) + off()}px`);
    else {
      set("alignSelf", "start");
      set("marginTop", "0px");
      set("marginTop", `${off()}px`);
    }
  }
  // only what still holds what was set here goes back: what its owner has set since stays
  return () => {
    for (const [what, value] of Object.entries(mine) as [Held, string][])
      if (s[what] === value) s[what] = before[what]!;
  };
}

/** A toast's height with all its words in view: what it has, and what scrolls in it. */
const wanted = (slot: HTMLElement) =>
  [...slot.querySelectorAll(".toast > div, .toast-text")].reduce(
    (sum, el) => sum + el.scrollHeight - el.clientHeight,
    slot.offsetHeight,
  );

/** Fits the toasts in `stack` (its place, whatever it holds; `slots`: each toast's) into the room there is, has every
 *  surface stay clear of them, and says how many have room: called as they or the surfaces change, before the page is
 *  drawn. */
export function giveWay(stack: HTMLElement, slots: HTMLElement[]): number {
  const corner = stack.getBoundingClientRect(),
    z = zoomOf(stack),
    rooms = new Map<Surface, number>();
  for (const surface of surfaces) {
    surface.undo?.(); // measured as it is without toasts
    surface.undo = undefined;
    const room = corner.width ? roomUnder(surface.el.getBoundingClientRect(), corner) : undefined; // 0: nothing is laid out (a test's page)
    if (room !== undefined) rooms.set(surface, room);
  }
  const least = Math.min(...rooms.values()); // Infinity where they meet none
  if (!slots.length || !corner.width) return toastsIn(least);
  const wants = slots.map(wanted),
    tall = (window.innerHeight * TALL) / z,
    bar = parseFloat(getComputedStyle(stack).getPropertyValue("--bar-height")) || 0,
    high = toastHeight(wants, corner.bottom / z - bar, tall);
  stack.style.setProperty(
    "--toast-height",
    `${Math.floor(Math.min(high, Math.max(LEAST, toastHeight(wants, least / z, tall))))}px`,
  );
  const height = slots.reduce((sum, el) => sum + slotRoom(el), 0) * z;
  for (const [surface, room] of rooms)
    if (height > room) surface.undo = lower(surface.el, corner.bottom - height - GAP);
  return toastsIn(least);
}

/** The room a toast takes in the stack: its height and the gap above it. */
export const slotRoom = (el: HTMLElement) => el.offsetHeight + (parseFloat(getComputedStyle(el).marginTop) || 0);
