// The gesture under every drag of rows (ItemList's, itemDrag.ts; one by its grip, gripDrag.ts): a mouse or a pen takes hold
// once it has moved a little; a finger so too, or after holding still a moment where a swipe should scroll. The box that
// scrolls does so at its edges, and Escape, a lost window or a cancelled pointer give the drag up.

/** How far a mouse or pen moves before it drags, a finger may tremble while it holds, and how long it holds. */
const SLOP = 4,
  TOUCH_SLOP = 8,
  HOLD_MS = 300;
/** The band at a scrolling box's top and bottom that scrolls it, and the most it scrolls a frame. */
const EDGE = 36,
  STEP = 14;

export type DragOf = {
  /** A finger holds still before it drags, so that a swipe scrolls: for what covers the page, not for a grip. */
  hold?: boolean;
  onStart: () => void;
  /** Where the pointer is: as the drag starts, on each move, and when what is under it has scrolled. */
  onMove: (clientX: number, clientY: number) => void;
  /** Over, always once: `started` whether it dragged at all, `drop` whether it was let go and not given up. */
  onEnd: (started: boolean, drop: boolean) => void;
};

/** A pointer is down on something in `box`: a drag if it goes on to move. Returns what gives it up. */
export function pressToDrag(down: PointerEvent, box: HTMLElement, drag: DragOf): () => void {
  const touch = down.pointerType === "touch",
    held = touch && !!drag.hold;
  let { clientX, clientY } = down;
  let started = false;
  let over = false;
  let frame = 0;
  let boxTop = 0;
  let scroller: Element | null = null;

  const move = () => {
    boxTop = box.getBoundingClientRect().top;
    drag.onMove(clientX, clientY);
  };
  // every frame while dragging: the pointer near an edge scrolls the box, and a scroll (that one, or a wheel) moves again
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
    if (box.getBoundingClientRect().top !== boxTop) move();
    frame = requestAnimationFrame(tick);
  };
  const start = () => {
    started = true;
    drag.onStart();
    document.getSelection()?.removeAllRanges();
    scroller = scrollerOf(box);
    move();
    frame = requestAnimationFrame(tick);
  };
  const end = (drop: boolean) => {
    if (over) return;
    over = true;
    clearTimeout(hold);
    cancelAnimationFrame(frame);
    for (const [type, on] of listeners) window.removeEventListener(type, on, true);
    drag.onEnd(started, drop);
  };

  const mine = (e: Event) => (e as PointerEvent).pointerId === down.pointerId;
  const listeners: [string, (e: Event) => void][] = [
    [
      "pointermove",
      (e) => {
        if (!mine(e)) return;
        ({ clientX, clientY } = e as PointerEvent);
        if (started) return move();
        const far = Math.hypot(clientX - down.clientX, clientY - down.clientY);
        if (held) {
          if (far > TOUCH_SLOP) end(false); // a swipe: the box scrolls
        } else if (far > (touch ? TOUCH_SLOP : SLOP)) start();
      },
    ],
    [
      "pointerup",
      (e) => {
        if (!mine(e)) return;
        ({ clientX, clientY } = e as PointerEvent);
        if (started) move();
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
  const hold = held ? setTimeout(start, HOLD_MS) : undefined;
  return () => end(false);
}

/** What scrolls a box: itself or the nearest one round it that does, else the page. */
function scrollerOf(box: HTMLElement): Element | null {
  for (let n: HTMLElement | null = box; n && n !== document.body; n = n.parentElement) {
    const y = getComputedStyle(n).overflowY;
    if ((y === "auto" || y === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return document.scrollingElement;
}
