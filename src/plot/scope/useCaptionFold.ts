// The Scope caption's keys fold into ⋯ when the tile is too narrow for them (#273): a full row needs about 770px with
// every choice on. Measured after layout, before paint, so it never spills; a small Scope is always folded.
import { type RefObject, useLayoutEffect, useRef, useState } from "react";

/** Whether the caption is folded; `watch` is what changes the keys' row (measured again when any changes). */
export function useCaptionFold(
  frame: RefObject<HTMLElement | null>,
  caption: RefObject<HTMLElement | null>,
  small: boolean,
  watch: readonly unknown[],
): boolean {
  const [folded, setFolded] = useState(small);
  /** The caption's full key row width when it last unfolded; 0 until measured. */
  const keyRowWidth = useRef(0);
  useLayoutEffect(() => {
    const figure = frame.current;
    const row = caption.current;
    if (!figure || !row) return;
    const measure = () => {
      if (small) {
        keyRowWidth.current = 0;
        setFolded(true);
        return;
      }
      if (!folded) {
        // Expanded: it spills only when the row cannot fit. Keep what it needs to unfold again.
        if (row.scrollWidth > row.clientWidth + 1) {
          keyRowWidth.current = row.scrollWidth;
          setFolded(true);
        }
      } else if (keyRowWidth.current === 0 || row.clientWidth >= keyRowWidth.current + 8) {
        // Unfold to measure when starting wide after a small tile, or when there is room again.
        setFolded(false);
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(figure);
    ro.observe(row);
    return () => ro.disconnect();
  }, [small, folded, ...watch]); // eslint-disable-line react-hooks/exhaustive-deps
  return folded;
}
