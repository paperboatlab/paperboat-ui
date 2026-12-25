// The drag of ItemList's rows, on the DOM itself: nothing renders while it goes, so a list of hundreds stays quick. The
// rows move aside to show where the drop lands, and one given up puts everything back. The gesture is dragGesture.ts's.
import { pageZoom } from "../theme/scale.ts";
import { pressToDrag } from "./dragGesture.ts";
import { type Block, dragShifts, dropAt } from "./itemListModel.ts";

export type ItemPressed = {
  /** The index (of the list's own items) of the row taken hold of. */
  held: number;
  /** The indexes that go with it, in order, `held` among them: asked as the drag starts. */
  lifted: () => number[];
  onStart: () => void;
  /** Let go where it moves them: before the item now at `to`. */
  onDrop: (to: number) => void;
};

/** A pointer is down on a row of `list` (its rows carry `data-top`, the index of the list's own item they belong to):
 *  drags it if it goes on to move. Returns what gives it up. */
export function pressRow(down: PointerEvent, list: HTMLElement, press: ItemPressed): () => void {
  const inList = (clientY: number) => (clientY - list.getBoundingClientRect().top) / pageZoom();
  const startY = inList(down.clientY);
  let blocks: (Block & { rows: HTMLElement[] })[] = [];
  let lifted: number[] = [];
  let gap = 0;
  let to: number | null = null;
  let drawn: number | null | undefined; // the `to` the rows standing aside were drawn for

  if (down.pointerType === "pen") list.setAttribute("data-pen", ""); // ItemList keeps a pen's touch from scrolling
  return pressToDrag(down, list, {
    hold: true,
    onStart: () => {
      const byItem = new Map<number, HTMLElement[]>();
      for (const row of list.querySelectorAll<HTMLElement>(":scope > [data-top]")) {
        const i = Number(row.dataset.top);
        byItem.set(i, [...(byItem.get(i) ?? []), row]);
      }
      blocks = [...byItem.values()].map((rows) => {
        const last = rows[rows.length - 1];
        return { rows, top: rows[0].offsetTop, height: last.offsetTop + last.offsetHeight - rows[0].offsetTop };
      });
      gap = blocks.length > 1 ? blocks[1].top - blocks[0].top - blocks[0].height : 0;
      lifted = press.lifted();
      press.onStart();
      list.setAttribute("data-moving", "");
      for (const i of lifted) for (const row of blocks[i].rows) row.setAttribute("data-lifted", "");
    },
    onMove: (_, clientY) => {
      const y = inList(clientY);
      to = dropAt(blocks, press.held, y);
      const shifts = dragShifts(blocks, lifted, press.held, to, y - startY, gap);
      const aside = drawn !== to;
      drawn = to;
      blocks.forEach((b, i) => {
        if (!aside && !lifted.includes(i)) return;
        for (const row of b.rows) row.style.transform = shifts[i] ? `translateY(${shifts[i]}px)` : "";
      });
    },
    onEnd: (started, drop) => {
      list.removeAttribute("data-pen");
      if (!started) return;
      list.removeAttribute("data-moving"); // first: the rows then go back without a transition
      for (const b of blocks)
        for (const row of b.rows) {
          row.removeAttribute("data-lifted");
          row.style.transform = "";
        }
      if (drop && to !== null) press.onDrop(to);
    },
  });
}
