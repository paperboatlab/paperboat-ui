// Where a floating window stands (floating.tsx: FloatingWindow, the docs window): in the app's window under its bar, moved
// and sized by the person, kept where they left it.

/** A box in the app's window, in its CSS pixels. */
export type Rect = { x: number; y: number; w: number; h: number };
/** The app's window: its size, the room its bar takes at the top (the window keys float over it) and the gutter. */
export type View = { width: number; height: number; top: number; gutter: number };
/** The edge or corner a resize drags. */
export type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export const EDGES: readonly Edge[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/** A floating window's size before a person ever gave it one, and the smallest it gets where the app's window has the
 *  room. */
export type FloatSizes = { size: { w: number; h: number }; min: { w: number; h: number } };
/** A page's: the docs window's (its contents folded away), and any floating window's that says no other. */
export const FLOAT_SIZES: FloatSizes = { size: { w: 620, h: 760 }, min: { w: 360, h: 280 } };
/** Below this width of the app's window (a phone, a slim split) a floating window covers it under its bar. */
export const FLOAT_NARROW = 640;
/** The room beside a dialog that is enough for a window to stand there, narrower than it is. */
export const FLOAT_BESIDE = 420;

export const isRect = (v: unknown): v is Rect => {
  const r = v as Rect | null;
  return !!r && [r.x, r.y, r.w, r.h].every((n) => typeof n === "number" && Number.isFinite(n));
};

const between = (v: number, least: number, most: number) => Math.min(Math.max(v, least), most);

/** The room under the bar and inside the gutters. */
const room = (view: View) => ({
  w: Math.max(0, view.width - 2 * view.gutter),
  h: Math.max(0, view.height - view.top - view.gutter),
});

/** Where the window stands: what was kept, made to fit the app's window; before that, at its right under the bar. In a
 *  narrow window, the whole of it under the bar. */
export function placeWindow(kept: Rect | undefined, view: View, { size, min }: FloatSizes = FLOAT_SIZES): Rect {
  const most = room(view);
  if (view.width < FLOAT_NARROW) return { x: view.gutter, y: view.top, w: most.w, h: most.h };
  const w = between(kept?.w ?? size.w, Math.min(min.w, most.w), most.w),
    h = between(kept?.h ?? size.h, Math.min(min.h, most.h), most.h);
  return {
    x: between(kept?.x ?? view.width - view.gutter - w, view.gutter, view.width - view.gutter - w),
    y: between(kept?.y ?? view.top, view.top, view.height - view.gutter - h),
    w,
    h,
  };
}

/** Where the window stands so as not to cover a dialog (`over`): beside it, at the side with more room, as wide as it
 *  is or as that side is. Undefined when it covers nothing of it as it is, or neither side has room. */
export function besideRect(r: Rect, over: Rect, view: View): Rect | undefined {
  if (r.x >= over.x + over.w || r.x + r.w <= over.x || r.y >= over.y + over.h || r.y + r.h <= over.y) return;
  const left = over.x - 2 * view.gutter,
    right = view.width - over.x - over.w - 2 * view.gutter,
    room = Math.max(left, right);
  if (room < Math.min(r.w, FLOAT_BESIDE)) return;
  const w = Math.min(r.w, room);
  return { ...r, w, x: right >= left ? over.x + over.w + view.gutter : over.x - view.gutter - w };
}

/** The window moved by `dx`, `dy`, still whole in the app's window. */
export const moveRect = (r: Rect, dx: number, dy: number, view: View, sizes?: FloatSizes): Rect =>
  placeWindow({ ...r, x: r.x + dx, y: r.y + dy }, view, sizes);

/** The window with an edge or a corner dragged by `dx`, `dy`: the other side stays, down to the smallest size, up to the
 *  room. */
export function resizeRect(
  r: Rect,
  edge: Edge,
  dx: number,
  dy: number,
  view: View,
  sizes: FloatSizes = FLOAT_SIZES,
): Rect {
  const { min } = sizes;
  let { x, y, w, h } = r;
  if (edge.includes("e")) w = between(r.w + dx, min.w, view.width - view.gutter - r.x);
  if (edge.includes("s")) h = between(r.h + dy, min.h, view.height - view.gutter - r.y);
  if (edge.includes("w")) {
    x = between(r.x + dx, view.gutter, r.x + r.w - min.w);
    w = r.x + r.w - x;
  }
  if (edge.includes("n")) {
    y = between(r.y + dy, view.top, r.y + r.h - min.h);
    h = r.y + r.h - y;
  }
  return placeWindow({ x, y, w, h }, view, sizes);
}
