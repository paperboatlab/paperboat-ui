// The canvas moves as little as it must to show a card that opens at its edge, or under its small map.
import { useReactFlow } from "@xyflow/react";
import { useLayoutEffect, type RefObject } from "react";

/** Room between the card and the canvas's edge, in px. */
const EDGE = 12;
/** How far a span moves to lie within another; a longer one starts where the other does. */
const shift = (from: number, to: number, min: number, max: number) =>
  Math.max(min + EDGE - from, Math.min(0, max - EDGE - to));

/** How far a card in view moves to lie beside the small map: to its left or above it, the shorter way that has room for it. */
function clear(card: DOMRect, map: DOMRect, canvas: DOMRect): { x: number; y: number } {
  const x = map.left - EDGE - card.right,
    y = map.top - EDGE - card.bottom;
  if (x >= 0 || y >= 0 || card.left >= map.right || card.top >= map.bottom) return { x: 0, y: 0 };
  const ways = [
    ...(card.left + x >= canvas.left + EDGE ? [{ x, y: 0 }] : []),
    ...(card.top + y >= canvas.top + EDGE ? [{ x: 0, y }] : []),
  ];
  return ways.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0] ?? { x: 0, y: 0 };
}

/** While `open` turns on: the card (`.block-float` in `root`) comes whole into the canvas's view, beside its small map. */
export function useIntoView(root: RefObject<HTMLElement | null>, open: boolean) {
  const { getViewport, setViewport } = useReactFlow();
  useLayoutEffect(() => {
    const card = open && root.current?.querySelector(".block-float")?.getBoundingClientRect();
    const canvas = root.current?.closest(".react-flow")?.getBoundingClientRect();
    if (!card || !canvas) return;
    let x = shift(card.left, card.right, canvas.left, canvas.right);
    let y = shift(card.top, card.bottom, canvas.top, canvas.bottom);
    const map = root.current?.closest(".react-flow")?.querySelector(".react-flow__minimap")?.getBoundingClientRect();
    if (map) {
      const more = clear(new DOMRect(card.x + x, card.y + y, card.width, card.height), map, canvas);
      x += more.x;
      y += more.y;
    }
    if (!x && !y) return;
    const at = getViewport();
    void setViewport({ x: at.x + x, y: at.y + y, zoom: at.zoom }, { duration: 200 });
  }, [open, root, getViewport, setViewport]);
}
