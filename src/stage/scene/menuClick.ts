// The right button over the scene: a drag with it moves the view, a click asks for the menu of what the scene stands in.
import { isClick } from "./picking.ts";

type Point = { x: number; y: number };
const point = (e: MouseEvent): Point => ({ x: e.clientX, y: e.clientY });

/**
 * Lets the `contextmenu` event out of `canvas` only when the button comes up where it went down. Linux and macOS send
 * it as the button goes down, before anyone can know whether a drag follows: that one is held back, and sent again when
 * the button comes up without one. Windows sends it after the button came up: it is dropped after a drag. A menu asked
 * for with the keyboard, or by a finger held still, goes through. Returns what stops listening.
 */
export function menuOnClick(canvas: HTMLElement): () => void {
  let down: Point | null = null;
  let dragged = false;
  let held = false;
  const onDown = (e: PointerEvent) => {
    down = e.pointerType === "touch" ? null : point(e);
    dragged = held = false;
  };
  const onMove = (e: PointerEvent) => {
    if (down && !isClick(down, point(e))) dragged = true;
  };
  const onMenu = (e: MouseEvent) => {
    if (!e.isTrusted) return; // the one sent again
    if (down) held = true;
    else if (dragged && e.button === 2) dragged = false;
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const onUp = (e: PointerEvent) => {
    onMove(e);
    const ask = held && !dragged;
    down = null;
    held = false;
    if (!ask) return;
    const { clientX, clientY, screenX, screenY, ctrlKey, shiftKey, altKey, metaKey } = e;
    const at = { clientX, clientY, screenX, screenY, ctrlKey, shiftKey, altKey, metaKey };
    canvas.dispatchEvent(
      new MouseEvent("contextmenu", { ...at, button: 2, bubbles: true, cancelable: true, composed: true }),
    );
  };
  const onCancel = () => {
    down = null;
    held = false;
  };
  const listen = { capture: true }; // before the orbit controls', which are on the canvas too
  canvas.addEventListener("pointerdown", onDown, listen);
  canvas.addEventListener("pointermove", onMove, listen);
  canvas.addEventListener("pointerup", onUp, listen);
  canvas.addEventListener("pointercancel", onCancel, listen);
  canvas.addEventListener("contextmenu", onMenu, listen);
  return () => {
    canvas.removeEventListener("pointerdown", onDown, listen);
    canvas.removeEventListener("pointermove", onMove, listen);
    canvas.removeEventListener("pointerup", onUp, listen);
    canvas.removeEventListener("pointercancel", onCancel, listen);
    canvas.removeEventListener("contextmenu", onMenu, listen);
  };
}
