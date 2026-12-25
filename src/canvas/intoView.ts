// The canvas moves as little as it must to show a card that opens at its edge.
import { useReactFlow } from "@xyflow/react";
import { useLayoutEffect, type RefObject } from "react";

/** Room between the card and the canvas's edge, in px. */
const EDGE = 12;
/** How far a span moves to lie within another; a longer one starts where the other does. */
const shift = (from: number, to: number, min: number, max: number) =>
  Math.max(min + EDGE - from, Math.min(0, max - EDGE - to));

/** While `open` turns on: the card (`.block-float` in `root`) comes whole into the canvas's view. */
export function useIntoView(root: RefObject<HTMLElement | null>, open: boolean) {
  const { getViewport, setViewport } = useReactFlow();
  useLayoutEffect(() => {
    const card = open && root.current?.querySelector(".block-float")?.getBoundingClientRect();
    const canvas = root.current?.closest(".react-flow")?.getBoundingClientRect();
    if (!card || !canvas) return;
    const x = shift(card.left, card.right, canvas.left, canvas.right);
    const y = shift(card.top, card.bottom, canvas.top, canvas.bottom);
    if (!x && !y) return;
    const at = getViewport();
    void setViewport({ x: at.x + x, y: at.y + y, zoom: at.zoom }, { duration: 200 });
  }, [open, root, getViewport, setViewport]);
}
