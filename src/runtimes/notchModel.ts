// The notch's geometry, its idle timer and what it does (Notch.tsx draws it and wires it to the page): no React, no
// DOM, so it is tested on its own. A notch is the frame itself rising through a .bay's edge: one outline, from the
// bay's edge up a concave fillet, round its top, down a fillet, which the bay's own border follows. At rest a small
// stadium with a key visual; open, the full content, as wide as it needs within the room the bay leaves it. Every
// measure is in px.

import type { IconName } from "../icons/iconSet.ts";
import type { PersonState } from "../people/PersonDisc.tsx";

export type NotchEdge = "bottom" | "top";

/**
 * rest: [width, height] at rest (wider when its key needs it); open: [width, height] open (its width before its content is measured; its height
 * always: content that doesn't fit scrolls inside). The height is the rise over the bay's inner edge. radius: the top corners, rest and open. fillet:
 * where it leaves the edge.
 */
export type NotchSize = { rest: [number, number]; open: [number, number]; radius: [number, number]; fillet: number };

/** The kit's notch (paperboat-ui#119): a stadium at rest, 132×28 or as wide as its key, 40 high open. */
export const NOTCH_SIZE: NotchSize = { rest: [132, 28], open: [560, 40], radius: [14, 20], fillet: 8 };

/** How far the notch keeps from what it avoids, and from the bay's corners, past its fillets. */
export const NOTCH_CLEAR = 6;
/** The room each side of the key at rest (parts.css `.notch-peek`'s padding). */
export const NOTCH_PAD = 13;
/**
 * How far its fillets keep from the bay's sides: the bay's own corner (--radius-bay: a card's 12, the gutter's 14 and
 * the border), so it never runs into a card's rounded foot.
 */
export const NOTCH_SIDE = 27;
/** Open, it rises to its full height first, then widens (closing: narrows, then sinks): the first step's time. */
export const NOTCH_STEP_MS = 170;
/** Opened by the pointer arriving, its keys come up under the pointer: a press on them this soon does nothing but keep it
 *  open, so a click meant to open it runs nothing. */
export const NOTCH_GUARD_MS = 300;
/** How long it stays open once the pointer and focus have left it. */
export const NOTCH_IDLE_MS = 2500;

/** A box in the bay's own frame: x from its left, y from its top (its border box). */
export type Box = { x: number; y: number; w: number; h: number };
/** An element the notch must not cover. `yieldTo`: it may step aside while the notch is open, when there is no room. */
export type Avoided = Box & { yieldTo?: boolean };

/** One shape of the notch: x and w across the bay, h its rise. */
export type Shape = { x: number; w: number; h: number; r: number };

export type NotchGeometry = {
  /** The layer's height: the open rise and the bay's border. */
  height: number;
  rest: Shape;
  open: Shape;
  /** The step between rest and open: the rest's width at the open height. */
  tall: Shape;
  /** The room the open content may take, across the bay: the content scrolls past it, and container queries see it. */
  room: { x: number; w: number };
  /** The indexes of the avoided elements that step aside while it is open. */
  yields: number[];
};

const overlaps = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;

export type NotchPlace = {
  /** The bay's border box. */
  width: number;
  height: number;
  avoid?: Avoided[];
  size?: NotchSize;
  edge?: NotchEdge;
  border?: number;
  /** The clearance at the bay's sides, past the fillets: the bay's corner radius. */
  side?: number;
  /** The open content's own box, [width, height], once measured: the open shape is as wide, within the room. */
  content?: [number, number];
  /** The width of the key at rest, once measured: the rest shape grows with it, within the room. */
  peekWidth?: number;
};

/**
 * Where the notch sits in a bay. At rest it is centred, at least `size.rest` wide and as wide as its key. Open, its room is the bay less its corners, and less the
 * elements it avoids that reach into its band (its open rise and a fillet from the edge): one left of the middle
 * narrows it from the left, one right of it from the right. An element that may yield is passed over, and steps aside
 * when the open shape would cover it. The open shape is as wide as its content (held to the room: the content then
 * scrolls inside), at least as wide as at rest, as high as `size.open`, centred as far as the room lets it.
 */
export function notchGeometry({
  width,
  height,
  avoid = [],
  size = NOTCH_SIZE,
  edge = "bottom",
  border = 1,
  side = NOTCH_SIDE,
  content,
  peekWidth,
}: NotchPlace): NotchGeometry {
  const {
    rest: [least, rh],
    open: [ow0, oh0],
    radius: [rr, or],
    fillet: f,
  } = size;
  const oh = oh0; // never taller than its size: content that doesn't fit the room scrolls inside it
  const band = oh + f + border;
  const inBand = (a: Avoided) => (edge === "bottom" ? a.y + a.h > height - band : a.y < band);
  let lo = side + NOTCH_CLEAR + f,
    hi = width - side - NOTCH_CLEAR - f;
  for (const a of avoid) {
    if (a.yieldTo || !inBand(a)) continue;
    if (a.x + a.w / 2 < width / 2) lo = Math.max(lo, a.x + a.w + NOTCH_CLEAR + f);
    else hi = Math.min(hi, a.x - NOTCH_CLEAR - f);
  }
  const room = { x: lo, w: Math.max(0, hi - lo) };
  const rw = Math.max(least, Math.min(peekWidth === undefined ? 0 : peekWidth + 2 * NOTCH_PAD, room.w));
  const w = Math.min(room.w, Math.max(rw, content?.[0] ?? ow0));
  const x = Math.min(Math.max((width - w) / 2, lo), hi - w);
  const restX = Math.min(Math.max((width - rw) / 2, lo), Math.max(lo, hi - rw));
  const yields = avoid.flatMap((a, i) =>
    a.yieldTo && inBand(a) && overlaps(a.x, a.x + a.w, x - f - NOTCH_CLEAR, x + w + f + NOTCH_CLEAR) ? [i] : [],
  );
  return {
    height: oh + border + 1,
    rest: { x: restX, w: rw, h: rh, r: rr },
    open: { x, w, h: oh, r: or },
    tall: { x: restX, w: rw, h: oh, r: or },
    room,
    yields,
  };
}

/**
 * The outline of shape `s` in a layer `height` tall, its base the bay's edge (the bottom): from the edge, a concave
 * fillet up, the rounded top, a fillet down. `closed`: closed under the bay's border, for the fill that hides it; else
 * open, for the line that carries the border round. The same commands at every size, so CSS can morph one into another.
 */
export function notchPath(height: number, s: Shape, fillet: number, closed: boolean): string {
  const r = Math.min(s.r, s.w / 2, s.h),
    f = fillet;
  const yb = height - 0.5,
    t = yb - 0.5 - s.h,
    a = s.x,
    b = s.x + s.w;
  const n = (v: number) => +v.toFixed(2);
  const d =
    `M ${n(a - f)} ${n(yb)} A ${f} ${f} 0 0 0 ${n(a)} ${n(yb - f)} L ${n(a)} ${n(t + r)} A ${n(r)} ${n(r)} 0 0 1 ${n(a + r)} ${n(t)} ` +
    `L ${n(b - r)} ${n(t)} A ${n(r)} ${n(r)} 0 0 1 ${n(b)} ${n(t + r)} L ${n(b)} ${n(yb - f)} A ${f} ${f} 0 0 0 ${n(b + f)} ${n(yb)}`;
  return closed ? `${d} L ${n(b + f)} ${height + 1} L ${n(a - f)} ${height + 1} Z` : d;
}

type Clock = { set: (run: () => void, ms: number) => unknown; clear: (id: unknown) => void };
const CLOCK: Clock = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
};

/**
 * The notch's idle timer: `arm` starts the wait; when it ends, `close` runs unless `busy` (the pointer is in it, focus
 * is in it, a menu in it is open), and then it waits again. `cancel` stops it.
 */
export function notchTimer(idleMs: number, close: () => void, busy: () => boolean, clock: Clock = CLOCK) {
  let id: unknown;
  const arm = () => {
    clock.clear(id);
    id = clock.set(() => (busy() ? arm() : close()), idleMs);
  };
  return { arm, cancel: () => clock.clear(id) };
}

/** Where the notch puts focus (Notch.tsx does it in the page). `to` gives false when it can't (that element is gone). */
export type NotchFocus<E> = {
  inside: () => boolean;
  /** The first control in the content that takes focus (not a disabled one). */
  toContent: () => void;
  /** The key at rest. */
  toKey: () => void;
  to: (el: E) => boolean;
};

/**
 * What the notch does, apart from the page: `set` opens or closes it (the app's, when controlled), `isOpen` reads it.
 * - Every opening, from anything (hover, focus, the key, the shortcut, the app's `open`, `openOn`), arms the idle timer
 *   (`opened`), so it never stays open with nothing in it.
 * - The key at rest opens it on Enter, Space or a click, and moves focus in (`key`), as the shortcut does.
 * - The shortcut opens it with focus in; again, it closes it and focus goes back where it came from (`shortcut`).
 * - Esc, when it is the topmost layer, closes it (`escape`; the kit's dismiss layers keep that Esc from the page, so a
 *   run's Esc only stops a run when the notch is closed). Focus that was in it goes to its key.
 * - Focus coming in by Tab (to the key) opens it and moves on into its content; focus handed back to the key on a close
 *   doesn't open it again (`focusIn`, `focusOut`).
 */
export function notchControl<E>({
  set,
  isOpen,
  timer,
  focus,
}: {
  set: (open: boolean) => void;
  isOpen: () => boolean;
  timer: { arm: () => void };
  focus: NotchFocus<E>;
}) {
  let origin: E | null = null,
    quiet = false,
    byEsc = false;
  return {
    opened: () => timer.arm(),
    /** It closed: focus that was in it goes back where it came from (to its key after Esc, or when that is gone). */
    closed: () => {
      if (focus.inside()) {
        quiet = true;
        if (byEsc || origin === null || !focus.to(origin)) focus.toKey();
      }
      origin = null;
      byEsc = false;
    },
    key: () => {
      if (!isOpen()) set(true);
      timer.arm();
      focus.toContent();
    },
    shortcut: () => {
      if (isOpen()) return set(false);
      set(true);
      timer.arm();
      focus.toContent();
    },
    escape: (): boolean => {
      if (!isOpen()) return false;
      byEsc = true;
      set(false);
      return true;
    },
    /** Focus came in from outside it, from `from` (null: from nowhere): `onKey` when it landed on the key at rest. */
    focusIn: (from: E | null, onKey: boolean) => {
      if (!focus.inside()) return;
      origin = from;
      if (quiet) return;
      if (!isOpen()) set(true);
      timer.arm();
      if (onKey) focus.toContent();
    },
    /** Focus left it. */
    focusOut: () => {
      quiet = false;
    },
  };
}

/**
 * The key visual at rest as data, for `Notch`'s `peek` (and `NotchKey`'s props): the state as a glyph (`icon`), or a
 * ring that fills (`ring`, 0 to 1) or turns (`spin`: busy with no known end); a grabber that fills (`progress`; null or
 * none: no grabber); its words (`text`) with a muted `unit` ("2.4 s", "line 12"). `tone` danger: a fault. Each app
 * keeps its own `peekOf`, from its state to this.
 */
export type NotchPeek = {
  icon?: IconName;
  ring?: number;
  spin?: boolean;
  progress?: number | null;
  tone?: "accent" | "danger";
  text?: string;
  unit?: string;
  /** Whose run it is, when it isn't the reader's own: their disc leads the key. */
  owner?: NotchOwner;
};

/** The person a run belongs to, as a progress line shows them (their disc, `PersonDisc`). */
export type NotchOwner = {
  name: string;
  /** Their colour: 1 for the first person. */
  color?: number;
  state?: PersonState;
  /** What the disc says when pointed at and to a screen reader, when it is more than the name ("Ada's run"). */
  label?: string;
  /** The names of the others they are shown with: names that start alike get more letters. */
  others?: readonly string[];
};

/** The ring a turning key shows when it says no `ring` of its own: a part of it, so its turn is seen. */
export const NOTCH_SPIN_RING = 0.3;

/**
 * What a narrow notch drops (`Notch`'s `drops`): the open content's parts, named in the order they go, the least
 * needed first. As few of them go as let the content fit its room: `fits` says whether it does with those dropped
 * (Notch.tsx sets them on the content as `data-drop` and measures). When none fits, all of them go.
 */
export function notchDrops(drops: readonly string[], fits: (dropped: string[]) => boolean): string[] {
  for (let n = 0; n < drops.length; n++) if (fits(drops.slice(0, n))) return drops.slice(0, n);
  return [...drops];
}
