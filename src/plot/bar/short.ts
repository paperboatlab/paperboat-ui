// One rule for every plot, by the height it has: a low one has the short form. Its name, state and keys are one row
// under it, its legend is text in the plot, and its signals and Add signal are in More; a figure's title stands over
// its plot, as the script draws it. A higher one has the row above and the bar under.
import { type RefObject, useLayoutEffect, useState } from "react";

/** A plot lower than this, in px, its row and bar counted, is a short one (a Board's Normal and Compact tiles, one of
 *  four plots in a figure). 0: none is, and every plot has the row above and the bar under. */
export const SHORT_BELOW = 220;

/** Whether the plot `box` holds is a short one, as its height changes. A plot that is not shown keeps what it was. */
export function useShort(box: RefObject<HTMLElement | null>): boolean {
  const [short, setShort] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const height = el.offsetHeight;
      if (height) setShort(height < SHORT_BELOW);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [box]);
  return short;
}
