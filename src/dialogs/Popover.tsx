// A popover anchored to a key: ⋯ in a run notch, a count that lists its items. It floats out to the page (a portal,
// fixed), so the notch's or the card's scroll never clips it and a canvas never zooms it. Below or above its key, its
// start or end edge on the key's; it takes the other side when there is no room and that side has more, and stays
// inside the window. Placed in the page's own px (a page at interface scale has CSS zoom on <html>). A press outside,
// Esc, a wheel elsewhere, a scroll that moves its key, or a resize closes it: it would be left where it opened. The kit's Select floats
// its menu the same way (`useFloat`).
import {
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useDismiss } from "./dismiss.tsx";
import { useFocusBack } from "./focusBack.ts";
import { usePanelShown } from "../layout/panelShown.ts";
import { pageZoom } from "../theme/scale.ts";

export type FloatSide = "below" | "above";
export type FloatAlign = "start" | "center" | "end";
export type FloatOptions = {
  /** The side it opens on when there is room. Default below. */
  side?: FloatSide;
  /** Its start (left) edge, centre, or end (right) edge on the key's. Default start. */
  align?: FloatAlign;
  /** Between the key and it, px. Default 6. */
  gap?: number;
};
type Box = { top: number; bottom: number; left: number; right: number };
/** Where it floats: the side it took, its top and left, and the height it may take when it is taller (its list scrolls). */
export type FloatPlace = { side: FloatSide; top: number; left: number; room?: number };

const MARGIN = 8; // from the window's edges

/** Where a box floats beside its anchor. Everything in the screen's pixels (rects, the window). */
export function placeFloat(
  anchor: Box,
  box: { width: number; height: number },
  view: { width: number; height: number },
  { side = "below", align = "start", gap = 6 }: FloatOptions = {},
): FloatPlace {
  const below = view.height - anchor.bottom - gap - MARGIN,
    above = anchor.top - gap - MARGIN;
  const fits = (s: FloatSide) => box.height <= (s === "below" ? below : above);
  const other: FloatSide = side === "below" ? "above" : "below";
  const s = !fits(side) && (side === "below" ? above > below : below > above) ? other : side;
  const room = s === "below" ? below : above,
    h = Math.min(box.height, room);
  const rawLeft =
    align === "center"
      ? (anchor.left + anchor.right - box.width) / 2
      : align === "start"
        ? anchor.left
        : anchor.right - box.width;
  const left = Math.max(MARGIN, Math.min(rawLeft, view.width - MARGIN - box.width));
  return {
    side: s,
    top: s === "below" ? anchor.bottom + gap : anchor.top - gap - h,
    left,
    ...(h < box.height ? { room } : {}),
  };
}

/**
 * Floats `float` beside `anchor` while `open`: its style (hidden until measured), placed again when `again` changes.
 * `minWidth` keeps it at least as wide as its key (a Select's menu). A wheel outside it, a scroll that moves its key
 * (the page, a pane holding the key), or a resize calls `onLeave`. `--float-room` is the height it may take, when it is taller than its side's room.
 */
export function useFloat(
  anchor: RefObject<HTMLElement | null>,
  float: RefObject<HTMLElement | null>,
  {
    open = true,
    minWidth,
    onLeave,
    again,
    ...options
  }: FloatOptions & { open?: boolean; minWidth?: boolean; onLeave: () => void; again?: unknown },
): CSSProperties {
  const [at, setAt] = useState<CSSProperties | null>(null);
  const [grown, setGrown] = useState(0);
  const { side, align, gap } = options;
  useLayoutEffect(() => {
    if (!open) {
      setAt(null);
      return;
    }
    const r = anchor.current?.getBoundingClientRect(),
      el = float.current;
    if (!r || !el) return;
    const z = (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || pageZoom();
    // at its own height, not the one it was given last time: else what grew past its side would lose its room again
    const given = el.style.getPropertyValue("--float-room");
    el.style.removeProperty("--float-room");
    const b = el.getBoundingClientRect();
    if (given) el.style.setProperty("--float-room", given);
    const width = minWidth ? Math.max(b.width, r.width) : b.width;
    const p = placeFloat(
      r,
      { width, height: b.height },
      { width: innerWidth, height: innerHeight },
      { side, align, gap },
    );
    setAt({
      top: p.top / z,
      left: p.left / z,
      ...(minWidth ? { minWidth: r.width / z } : {}),
      ...(p.room !== undefined ? { "--float-room": `${p.room / z}px` } : {}),
    } as CSSProperties);
  }, [open, again, grown, side, align, gap, minWidth]); // eslint-disable-line react-hooks/exhaustive-deps -- refs
  useEffect(() => {
    // placed again when what it holds changes its size (a list that loads)
    const el = float.current;
    if (!open || !el || typeof ResizeObserver === "undefined") return;
    let size = "";
    const ro = new ResizeObserver(([e]) => {
      const now = `${Math.round(e.contentRect.width)}×${Math.round(e.contentRect.height)}`;
      if (size && now !== size) setGrown((n) => n + 1);
      size = now;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, float]);
  const leave = useRef(onLeave);
  leave.current = onLeave;
  useEffect(() => {
    if (!open) return;
    // a wheel in it, or in a float opened from it (a Select's menu in a popover), is its own
    const off = (e: Event) => {
      if (
        !(
          e.target instanceof Node &&
          (float.current?.contains(e.target) || (e.target as Element).closest?.(".pop-float, .select-float"))
        )
      )
        leave.current();
    };
    // a scroll that moves its key (the page, a pane the key is in); a log scrolling itself elsewhere leaves it open
    const moved = (e: Event) => {
      const a = anchor.current;
      if (e.target instanceof Node && (e.target.nodeType === 9 || (a && e.target.contains(a)))) leave.current();
    };
    addEventListener("wheel", off, { capture: true, passive: true });
    addEventListener("scroll", moved, true);
    addEventListener("resize", off);
    return () => {
      removeEventListener("wheel", off, { capture: true });
      removeEventListener("scroll", moved, true);
      removeEventListener("resize", off);
    };
  }, [open, float, anchor]);
  return at ?? { visibility: "hidden", top: 0, left: 0 };
}

/** Drawn while open: `{open && <Popover anchor={keyRef} …/>}`. `bare` leaves the box to what it holds (a Menu). */
export function Popover({
  anchor,
  label,
  side,
  align,
  gap,
  bare,
  autoFocus,
  role = "group",
  className = "",
  onClose,
  children,
}: FloatOptions & {
  /** The key it hangs from: a press on it is left to its own click, which toggles the popover. The key itself, or a
   *  wrapper that is `inline-flex` round it (an inline span's box is its line, not the key). */
  anchor: RefObject<HTMLElement | null>;
  /** What it holds (its aria-label). */
  label: string;
  /** No popover box: only the float, for a Menu or a list with its own. */
  bare?: boolean;
  /** Opened from the keyboard: the focus goes to its first item (a menu's first enabled one) once it is placed. */
  autoFocus?: boolean;
  /** What the box is to a screen reader: a labelled group, or a dialog when it holds a small form (a colour wheel). */
  role?: "group" | "dialog";
  className?: string;
  /** Why it closes: a press `outside`, `escape`, or the page moving from under it (`leave`). Most callers ignore it. */
  onClose: (reason?: "outside" | "escape" | "leave") => void;
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const style = useFloat(anchor, box, { side, align, gap, onLeave: () => onClose("leave") });
  useDismiss(box, (reason) => onClose(reason), { triggerRef: anchor });
  useFocusBack();
  // opened from a panel's content that goes off: it goes with it
  const shown = usePanelShown();
  useEffect(() => {
    if (!shown) onClose("leave");
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps -- as it goes off
  const placed = style.visibility !== "hidden"; // a hidden item takes no focus
  useEffect(() => {
    if (placed && autoFocus)
      box.current
        ?.querySelector<HTMLElement>(
          '.menu-item:not([aria-disabled="true"]), button:not(:disabled), input, select, textarea, [tabindex="0"]',
        )
        ?.focus({ preventScroll: true }); // it is fixed, placed inside the window: a scroll would only close it
  }, [placed]); // eslint-disable-line react-hooks/exhaustive-deps -- once placed
  return createPortal(
    // a portal's keys still bubble up React's tree: not to the canvas or the notch it was opened from
    <div
      ref={box}
      className={`pop-float${bare ? "" : " popover"}${className ? ` ${className}` : ""}`}
      data-own-keys
      style={style}
      role={bare ? undefined : role}
      aria-label={bare ? undefined : label}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  );
}
