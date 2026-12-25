// A drag to any place among rows that hold rows (an algorithm's loops and the steps in them): a copy of what is dragged goes
// with the pointer, and a line shows where it lands. The rows stay as they are until the drop. The app says which places
// there are, in and between its rows, and what a drop does; the grip (`.row-grip`) and the line are in ui.css. The keys
// for the same move are the app's too: ↑ ↓ among the rows, ← → out of a row and into the one above.
import { pageZoom } from "../theme/scale.ts";
import { pressToDrag } from "./dragGesture.ts";

/** Where a drop can land: a line `y` pixels down the window from `left` to `right`, and what it means to the app. */
export type DropPlace<T> = { at: T; y: number; left: number; right: number };

export type GripPressed<T> = {
  /** What goes with the pointer: its text, or a copy that the app draws. */
  copy: () => string | HTMLElement;
  /** The places there are now; asked on each move, as rows can change while one is dragged. */
  places: () => DropPlace<T>[];
  onDrop: (at: T) => void;
  /** Taken hold of, and let go or given up. */
  onLift?: (up: boolean) => void;
};

/** Lines this near to each other are told apart by how far right the pointer is: out of a loop, or in it at its end. */
const NEAR = 10;
/** How far outside the box a pointer still is at one of its places. */
const AWAY = 40;

/** The place whose line is nearest above or below the pointer; of the lines close by that one, the innermost that begins left
 *  of the pointer. */
export function placeAt<T>(places: readonly DropPlace<T>[], x: number, y: number): DropPlace<T> | null {
  const far = (p: DropPlace<T>) => Math.abs(p.y - y),
    nearest = places.reduce<DropPlace<T> | null>((best, p) => (best && far(best) <= far(p) ? best : p), null);
  if (!nearest) return null;
  const near = places.filter((p) => Math.abs(p.y - nearest.y) <= NEAR).sort((p, q) => p.left - q.left);
  return near.filter((p) => p.left <= x).pop() ?? near[0];
}

/** A pointer is down on the grip of a row in `box`, or on a key whose thing can be dragged into it (a click on the key
 *  stays a click). Drags it if it goes on to move. Returns what gives it up. */
export function pressGrip<T>(down: PointerEvent, box: HTMLElement, press: GripPressed<T>): () => void {
  let copy: HTMLElement | null = null;
  let line: HTMLElement | null = null;
  let place: DropPlace<T> | null = null;
  return pressToDrag(down, box, {
    onStart: () => {
      const drawn = press.copy();
      copy = document.createElement("div");
      copy.className = "drag-copy";
      copy.append(drawn);
      line = document.createElement("div");
      line.className = "drop-line";
      document.body.append(line, copy);
      document.documentElement.setAttribute("data-dragging", "");
      press.onLift?.(true);
    },
    onMove: (x, y) => {
      if (!copy || !line) return;
      const z = pageZoom(),
        to = (el: HTMLElement, left: number, top: number) => {
          el.style.transform = `translate(${left / z}px, ${top / z}px)`;
        };
      to(copy, x + 12, y + 8);
      const r = box.getBoundingClientRect(),
        over = x >= r.left - AWAY && x <= r.right + AWAY && y >= r.top - AWAY && y <= r.bottom + AWAY;
      place = over ? placeAt(press.places(), x, y) : null;
      line.hidden = !place;
      if (!place) return;
      line.style.width = `${(place.right - place.left) / z}px`;
      to(line, place.left, place.y);
    },
    onEnd: (started, drop) => {
      if (!started) return;
      copy?.remove();
      line?.remove();
      document.documentElement.removeAttribute("data-dragging");
      // the click that comes of letting go is not one on the key under the pointer
      const stop = (e: Event) => e.stopPropagation();
      window.addEventListener("click", stop, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", stop, true));
      press.onLift?.(false);
      if (drop && place) press.onDrop(place.at);
    },
  });
}
