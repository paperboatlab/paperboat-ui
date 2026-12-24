// Where the focus goes when what floats over the page closes: back to the control that opened it, or, when that has gone
// (a menu's row, the search's field, a key the work took away), to what had the focus under it: the key a menu hangs
// from, the note behind the search, the dialog still open below. When none of these is there any more, to the main view,
// as when a panel hides, never to the page's body, where the arrows and Enter do nothing (simplicial#574).
import { useEffect, useRef } from "react";
import { focusTarget, mainViewOf } from "../layout/mainView.ts";
import { topModal } from "./modal.ts";

/** Boxes over the page: what has the focus in one had taken it from what is under it. The bar's menus are one box with
 *  their titles: the keys go back to the page from them, not to a title. */
const FLOATS = '[role="dialog"], [role="menu"], [data-own-keys], .toasts';
const floatOf = (el: Element | null) => el?.closest?.('[role="menubar"]') ?? el?.closest?.(FLOATS) ?? null;
const nowhere = () => !document.activeElement || document.activeElement === document.body;

/** What had the focus last: the page's own, then in each box over it that was opened since. */
let trail: { el: HTMLElement; box: Element | null }[] = [];

let watching = false;
/** Added once, as the kit is first loaded: before the first window opens. */
function watch() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  window.addEventListener(
    "focusin",
    (e) => {
      const el = e.target as HTMLElement,
        box = floatOf(el),
        i = trail.findIndex((t) => t.box === box);
      trail = [...(box ? trail.slice(0, i < 0 ? undefined : i).filter((t) => t.el.isConnected) : []), { el, box }];
    },
    true,
  );
  // left for nothing: a press on an empty place of the page, not a menu that ran a row (it takes the focus off itself)
  window.addEventListener("focusout", (e) => !e.relatedTarget && !floatOf(e.target as Element) && forget(), true);
  for (const t of ["pointerdown", "keydown"])
    window.addEventListener(t, (e) => nowhere() && !floatOf(e.target as Element) && forget(), true);
}
const forget = () => {
  trail = [];
};
watch();

/** What has the focus now, then what had it under that. Empty when nothing has it. */
export function focusPlace(): HTMLElement[] {
  if (typeof document === "undefined") return [];
  const at = nowhere() ? [] : [document.activeElement as HTMLElement];
  return [...new Set([...at, ...trail.map((t) => t.el).reverse()])];
}

/** The key a window opens on: the primary one, else its first action that isn't red (a confirm of a danger key opens
 *  on Cancel, so Enter never deletes), else any button that isn't; never the head's × before the actions, and never a
 *  red key (querySelector with a list takes the first in the document, which the × was). */
export const firstKey = (root: HTMLElement) =>
  root.querySelector<HTMLElement>("button.primary:not(:disabled)") ??
  root.querySelector<HTMLElement>(".dialog-actions button:not(:disabled, .danger)") ??
  root.querySelector<HTMLElement>("button:not(:disabled, .danger)") ??
  root.querySelector<HTMLElement>("button");

/** Gives a focus that is nowhere to the first of `place` still there, in the dialog still open if there is one; else to
 *  that dialog, or the main view. Nothing had it before (an empty `place`): it stays so. */
export function focusBackTo(place: readonly HTMLElement[]) {
  const below = topModal();
  for (const el of place) {
    if (!nowhere()) return;
    if (el.isConnected && (!below || below.contains(el))) el.focus({ preventScroll: true });
  }
  if (!nowhere()) return;
  if (below) firstKey(below)?.focus();
  else if (place.length) {
    const main = mainViewOf();
    if (main) focusTarget(main).focus({ preventScroll: true });
  }
}

/** For what floats without being a dialog (a popover, a menu, a picker): closed with the focus inside it, while `open`,
 *  it gives the focus back. One that closed because the user went on elsewhere takes it from nothing. */
export function useFocusBack(open = true) {
  const place = useRef<HTMLElement[] | null>(null);
  if (!open) place.current = null;
  else place.current ??= focusPlace();
  useEffect(() => {
    const from = place.current;
    if (open && from) return () => focusBackTo(from);
  }, [open]);
}
