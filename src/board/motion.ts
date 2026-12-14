// The Board's motion, on the kit's tokens only: cards gliding to their new places on --glide (a FLIP: each card is
// drawn where it was with a transform, which the stylesheet's transition on --glide takes away), a removed card fading
// on --motion before it goes. Only transform and opacity move, so nothing is laid out again while it moves; with
// reduced motion the tokens are 0 ms and everything changes at once.
import { useLayoutEffect, useRef, type RefObject } from "react";
import { ms } from "../feedback/toastModel.ts";

/** A duration token (--motion, --glide) as `el` computes it, in ms; 0 where none is set (and under reduced motion). */
export function tokenMs(el: Element | null, token: "--motion" | "--glide"): number {
  if (!el || typeof getComputedStyle === "undefined") return 0;
  return ms(getComputedStyle(el).getPropertyValue(token), 0);
}

/**
 * Glides the grid's children marked `data-glide` from where they were laid out to where they are now, whenever `key`
 * changes (an arrangement, a card gone or come). `still`: a change of it is no move to show (the grid laid out again
 * for another width, another tab): they jump. Places are the grid's own (offsetLeft, offsetTop: the grid is their
 * offset parent), so a scroll is no move.
 */
export function useGlide(grid: RefObject<HTMLElement | null>, key: string, still: string) {
  const was = useRef(new Map<string, { x: number; y: number }>());
  const stillWas = useRef(still);
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again only when the arrangement changes
  useLayoutEffect(() => {
    const g = grid.current;
    if (!g) {
      was.current.clear();
      return;
    }
    const els = [...g.querySelectorAll<HTMLElement>(":scope > [data-glide]")];
    const now = new Map(els.map((el) => [el.dataset.glide ?? "", { x: el.offsetLeft, y: el.offsetTop }]));
    if (stillWas.current === still) {
      const moved: [HTMLElement, number, number][] = [];
      for (const el of els) {
        const from = was.current.get(el.dataset.glide ?? ""),
          to = now.get(el.dataset.glide ?? "");
        if (!from || !to) continue;
        const dx = from.x - to.x,
          dy = from.y - to.y;
        if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) moved.push([el, dx, dy]);
      }
      // drawn where they were, at once; then the stylesheet's transition (--glide) takes the transform away
      for (const [el, dx, dy] of moved) {
        el.style.transition = "none";
        el.style.transform = `translate(${dx}px, ${dy}px)`;
      }
      if (moved.length) void g.offsetWidth;
      for (const [el] of moved) {
        el.style.transition = "";
        el.style.transform = "";
      }
    }
    was.current = now;
    stillWas.current = still;
  }, [key, still]);
}
