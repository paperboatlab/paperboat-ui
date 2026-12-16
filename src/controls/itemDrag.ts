// The drag of ItemList's rows, on the DOM itself: nothing renders while it goes, so a list of hundreds stays quick.
// A mouse or a pen takes hold once it has moved a little; a finger after holding still a moment, so a swipe still
// scrolls. The rows move aside to show where the drop lands, a long list scrolls at its edges, and Escape, a lost
// window or a cancelled pointer put everything back.
import { dragShifts, dropAt, type Block } from "./itemListModel.ts";
import { pageZoom } from "../theme/scale.ts";

/** How far a mouse or pen moves before it drags, a finger may tremble while it holds, and how long it holds. */
const SLOP = 4,
  TOUCH_SLOP = 8,
  HOLD_MS = 300;
/** The band at a scrolling list's top and bottom that scrolls it, and the most it scrolls a frame. */
const EDGE = 36,
  STEP = 14;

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
  const touch = down.pointerType === "touch";
  const inList = (clientY: number) => (clientY - list.getBoundingClientRect().top) / pageZoom();
  const startY = inList(down.clientY);
  let blocks: (Block & { rows: HTMLElement[] })[] = [];
  let lifted: number[] = [];
  let gap = 0;
  let to: number | null = null;
  let drawn: number | null | undefined; // the `to` the rows standing aside were drawn for
  let clientY = down.clientY;
  let started = false;
  let over = false;
  let frame = 0;
  let listTop = 0;
  let scroller: Element | null = null;

  const draw = () => {
    const y = inList(clientY);
    listTop = list.getBoundingClientRect().top;
    to = dropAt(blocks, press.held, y);
    const shifts = dragShifts(blocks, lifted, press.held, to, y - startY, gap);
    const aside = drawn !== to;
    drawn = to;
    blocks.forEach((b, i) => {
      if (!aside && !lifted.includes(i)) return;
      for (const row of b.rows) row.style.transform = shifts[i] ? `translateY(${shifts[i]}px)` : "";
    });
  };
  // every frame while dragging: the pointer near an edge scrolls the list, and a scroll (that one, or a wheel) redraws
  const tick = () => {
    if (scroller) {
      const page = scroller === document.scrollingElement;
      const r = scroller.getBoundingClientRect();
      const top = page ? 0 : r.top;
      const bottom = page ? window.innerHeight : r.bottom;
      const near =
        clientY < top + EDGE ? clientY - (top + EDGE) : clientY > bottom - EDGE ? clientY - (bottom - EDGE) : 0;
      if (near) scroller.scrollTop += Math.sign(near) * Math.ceil((Math.min(Math.abs(near), EDGE) / EDGE) * STEP);
    }
    if (list.getBoundingClientRect().top !== listTop) draw();
    frame = requestAnimationFrame(tick);
  };

  const start = () => {
    started = true;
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
    document.getSelection()?.removeAllRanges();
    scroller = scrollerOf(list);
    draw();
    frame = requestAnimationFrame(tick);
  };

  const end = (drop: boolean) => {
    if (over) return;
    over = true;
    clearTimeout(hold);
    cancelAnimationFrame(frame);
    for (const [type, on] of listeners) window.removeEventListener(type, on, true);
    list.removeAttribute("data-pen");
    if (!started) return;
    list.removeAttribute("data-moving"); // first: the rows then go back without a transition
    for (const b of blocks)
      for (const row of b.rows) {
        row.removeAttribute("data-lifted");
        row.style.transform = "";
      }
    if (drop && to !== null) press.onDrop(to);
  };

  const mine = (e: Event) => (e as PointerEvent).pointerId === down.pointerId;
  const listeners: [string, (e: Event) => void][] = [
    [
      "pointermove",
      (e) => {
        if (!mine(e)) return;
        const p = e as PointerEvent;
        clientY = p.clientY;
        if (started) return draw();
        const far = Math.hypot(p.clientX - down.clientX, p.clientY - down.clientY);
        if (touch) {
          if (far > TOUCH_SLOP) end(false); // a swipe: the list scrolls
        } else if (far > SLOP) start();
      },
    ],
    [
      "pointerup",
      (e) => {
        if (!mine(e)) return;
        clientY = (e as PointerEvent).clientY;
        if (started) draw();
        end(true);
      },
    ],
    ["pointercancel", (e) => mine(e) && end(false)],
    [
      "keydown",
      (e) => {
        if (!started || (e as KeyboardEvent).key !== "Escape") return;
        e.preventDefault();
        e.stopImmediatePropagation(); // dropping the drag is all this Escape does
        end(false);
      },
    ],
    ["blur", (e) => e.target === window && end(false)],
    ["contextmenu", (e) => e.preventDefault()], // a finger held still asks for one
  ];
  for (const [type, on] of listeners) window.addEventListener(type, on, true);
  if (down.pointerType === "pen") list.setAttribute("data-pen", ""); // ItemList keeps a pen's touch from scrolling
  const hold = touch ? setTimeout(start, HOLD_MS) : undefined;
  return () => end(false);
}

/** What scrolls a list: itself or the nearest box round it that does, else the page. */
function scrollerOf(list: HTMLElement): Element | null {
  for (let n: HTMLElement | null = list; n && n !== document.body; n = n.parentElement) {
    const y = getComputedStyle(n).overflowY;
    if ((y === "auto" || y === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return document.scrollingElement;
}
