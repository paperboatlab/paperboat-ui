// Keeps a menu inside the window, whole or scrolling: one at the pointer (a file's, a tab's), a submenu beside its item,
// and one that CSS hangs under its title in the bar. It is measured as drawn, never by how many entries it may have.
// What hangs from a key as a Popover is placed by `placeFloat`, which takes the side with more room.
import { useLayoutEffect, type RefObject } from "react";
import { pageZoom } from "../theme/scale.ts";

type Size = { width: number; height: number };
type At = { left: number; top: number };

const MARGIN = 8; // from the window's edges
const OVER = 4; // a submenu's edge over its item's menu, so the pointer crosses no gap

/** Where a box goes, in the screen's pixels: at its place when it fits there, else moved left and up until it does. */
export const inWindow = (at: At, box: Size, view: Size): At => ({
  left: Math.max(MARGIN, Math.min(at.left, view.width - MARGIN - box.width)),
  top: Math.max(MARGIN, Math.min(at.top, view.height - MARGIN - box.height)),
});

/** Where a submenu opens: right of its item, or left of it when it doesn't fit there and the left has more room; its
 *  first entry in line with the item. */
export const besideItem = (item: At & { right: number }, box: Size, view: Size): At => {
  const fits = item.right - OVER + box.width <= view.width - MARGIN;
  return {
    left: fits || view.width - item.right >= item.left ? item.right - OVER : item.left + OVER - box.width,
    top: item.top - 6,
  };
};

/**
 * Places `box` as it opens (`open`: whether it is, or what is: another menu is placed anew). `from` is the pointer
 * (screen pixels), the "item" a submenu is in, or the "title" it hangs under, where CSS put it: that one only moves
 * sideways. Lower than its entries it gets `data-scrolls` (ui.css).
 */
export function useInWindow(
  box: RefObject<HTMLElement | null>,
  from: { x: number; y: number } | "item" | "title",
  open: unknown = true,
) {
  const { x, y } = typeof from === "object" ? from : { x: 0, y: 0 };
  useLayoutEffect(() => {
    const el = box.current;
    if (!open || !el) return;
    const s = el.style,
      view = { width: window.innerWidth, height: window.innerHeight },
      z = (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || pageZoom();
    const hangs = from === "title";
    s.maxHeight = s.translate = "";
    delete el.dataset.scrolls;
    if (!hangs) s.left = s.top = "0";
    const drawn = el.getBoundingClientRect(),
      most = view.height - MARGIN - (hangs ? drawn.top : MARGIN);
    if (drawn.height > most) {
      s.maxHeight = `${most / z}px`;
      el.dataset.scrolls = "";
    }
    const r = el.getBoundingClientRect(); // wider now, by its scroll bar
    if (hangs) {
      const dx = inWindow(r, r, view).left - r.left;
      if (dx) s.translate = `${dx / z}px 0`;
      return;
    }
    const at = from === "item" ? besideItem(el.parentElement!.getBoundingClientRect(), r, view) : { left: x, top: y };
    const to = inWindow(at, r, view);
    // from where 0, 0 was drawn: the window's corner, or that of a part round it that is moving
    s.left = `${(to.left - r.left) / z}px`;
    s.top = `${(to.top - r.top) / z}px`;
  }, [open, x, y]); // eslint-disable-line react-hooks/exhaustive-deps -- `from` is the same kind each time
}
