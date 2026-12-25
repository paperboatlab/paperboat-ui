// The canvas moves as little as it must to show a card that opens at its edge, or under its small map or its tools.
import { useReactFlow } from "@xyflow/react";
import { useLayoutEffect, type RefObject } from "react";

/** Room between the card and the canvas's edge, in px. */
const EDGE = 12;
/** What stays in its place over the canvas: the small map, the tools, a subsystem's path. */
const FIXED = ".react-flow__panel:not(.react-flow__attribution)";
/** How far a span moves to lie within another; a longer one starts where the other does. */
const shift = (from: number, to: number, min: number, max: number) =>
  Math.max(min + EDGE - from, Math.min(0, max - EDGE - to));

/** How far a card in view moves to lie clear of what is fixed on the canvas (its small map, its tools): the shortest way
 *  left, right, up or down that keeps it in view; none where there is no room. */
function clear(card: DOMRect, fixed: DOMRect[], canvas: DOMRect): { x: number; y: number } {
  const ways = fixed.flatMap((f) => [
    { x: f.left - EDGE - card.right, y: 0 },
    { x: f.right + EDGE - card.left, y: 0 },
    { x: 0, y: f.top - EDGE - card.bottom },
    { x: 0, y: f.bottom + EDGE - card.top },
  ]);
  const free = ({ x, y }: { x: number; y: number }) => {
    const [left, right, top, bottom] = [card.left + x, card.right + x, card.top + y, card.bottom + y];
    return (
      left > canvas.left &&
      right < canvas.right &&
      top > canvas.top &&
      bottom < canvas.bottom &&
      fixed.every((f) => right < f.left || left > f.right || bottom < f.top || top > f.bottom)
    );
  };
  const stay = { x: 0, y: 0 };
  return [stay, ...ways.sort((a, b) => Math.abs(a.x + a.y) - Math.abs(b.x + b.y))].find(free) ?? stay;
}

/** While `open` turns on: the card (`.block-float` in `root`) comes whole into the canvas's view, clear of what is fixed there. */
export function useIntoView(root: RefObject<HTMLElement | null>, open: boolean) {
  const { getViewport, setViewport } = useReactFlow();
  useLayoutEffect(() => {
    const card = open && root.current?.querySelector(".block-float")?.getBoundingClientRect();
    const canvas = root.current?.closest(".react-flow")?.getBoundingClientRect();
    if (!card || !canvas) return;
    const edge = {
      x: shift(card.left, card.right, canvas.left, canvas.right),
      y: shift(card.top, card.bottom, canvas.top, canvas.bottom),
    };
    const fixed = root.current?.closest(".react-flow")?.querySelectorAll(FIXED) ?? [];
    const more = clear(
      new DOMRect(card.x + edge.x, card.y + edge.y, card.width, card.height),
      [...fixed].map((e) => e.getBoundingClientRect()),
      canvas,
    );
    const [x, y] = [edge.x + more.x, edge.y + more.y];
    if (!x && !y) return;
    const at = getViewport();
    void setViewport({ x: at.x + x, y: at.y + y, zoom: at.zoom }, { duration: 200 });
  }, [open, root, getViewport, setViewport]);
}
