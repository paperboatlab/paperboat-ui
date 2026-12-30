// What a modal dialog needs besides its scrim (paperboat-ui#387, found in Simplicial's Save results): Tab goes round
// inside the topmost dialog instead of out to the page; the app's shortcuts (`useShortcuts`) and the browser's reload
// (Ctrl R, Cmd R, F5) are off while one is open. Dialog registers its scrim with `useModal`, the command search its box;
// the rest asks `dialogOpen()`. The toasts stand over a dialog and are part of it meanwhile: Tab goes on to their keys
// after its own, and a screen reader, which reads nothing outside a modal dialog, finds them in it. A dialog that stays
// on top (Dialog's `onTop`, the scrim's `on-top`) is over the ones opened after it too, and the keys stay in it.
import { useLayoutEffect, type RefObject } from "react";
import { commandKey } from "../commands/keys.ts";
import { commandsHeld } from "../menus/holdKeys.ts";
import { composing } from "../controls/composing.ts";

const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The open dialogs' scrims, the topmost last. */
const open: HTMLElement[] = [];
const stays = (el: Element | null | undefined): boolean => !!el?.classList.contains("on-top");

/** True while a Dialog is open: the app's shortcuts run nothing then. */
export const dialogOpen = (): boolean => open.length > 0;

/** How many are open, one over another. */
export const dialogCount = (): number => open.length;

/** The topmost open dialog's scrim. */
export const topModal = (): HTMLElement | undefined => open[open.length - 1];

/** True while the dialog on top is the search (`data-search`), which its own key, Ctrl K, still closes. */
export const searchOpen = (): boolean => !!open[open.length - 1]?.hasAttribute("data-search");

const shown = (el: HTMLElement, root: HTMLElement): boolean => {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    if (n.hidden) return false;
    const s = getComputedStyle(n);
    if (s.display === "none" || (n === el && s.visibility === "hidden")) return false;
    if (n === root) break;
  }
  return true;
};

/** What Tab can reach in `root`, in order: not what is disabled or hidden. */
export function tabbables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => shown(el, root));
}

/** Where Tab (or Shift Tab, `back`) must go from `at` among `list`, then `after` (elsewhere in the page), to stay
 *  inside: the first or last at an end, or from something in neither; the other list's end from one to the other;
 *  `undefined` when the browser's own step stays inside. */
export function tabTarget<T>(list: readonly T[], at: unknown, back: boolean, after: readonly T[] = []): T | undefined {
  const all = [...list, ...after];
  const i = all.indexOf(at as T),
    last = all.length - 1;
  if (i < 0) return all[back ? last : 0];
  if (i === (back ? 0 : last)) return all[back ? last : 0];
  const next = back ? i - 1 : i + 1;
  return i < list.length === next < list.length ? undefined : all[next];
}

/** The page's toasts (`setToasts`): their box, whether or not it holds any now. */
let toasts: HTMLElement | null = null;
/** The toasts' keys Tab reaches from the topmost dialog. In a window that can't carry on (holdWindow) only their ×;
 *  none from the search, which lies over them and has a Tab of its own. */
const toastKeys = (): HTMLElement[] =>
  !toasts || searchOpen() ? [] : tabbables(toasts).filter((el) => !commandsHeld() || el.classList.contains("remove"));
/** The toasts belong to the topmost dialog, for a screen reader. */
const ownToasts = () =>
  open.forEach((el, i) => {
    const box = el.matches("[aria-modal]") ? el : el.querySelector("[aria-modal]");
    if (toasts && i === open.length - 1 && !searchOpen()) box?.setAttribute("aria-owns", toasts.id);
    else box?.removeAttribute("aria-owns");
  });
/** Toasts.tsx says which box is the toasts' as it is mounted, and null as it goes. */
export function setToasts(el: HTMLElement | null) {
  toasts = el;
  ownToasts();
}

/** Ctrl R, Cmd R and F5: the browser's reload. */
export const isReload = (e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">) =>
  e.key === "F5" || (commandKey(e) && !e.altKey && e.key.toLowerCase() === "r");

const onKey = (e: KeyboardEvent) => {
  const scrim = open[open.length - 1];
  if (!scrim) return;
  if (isReload(e)) return e.preventDefault();
  if (e.key !== "Tab" || e.ctrlKey || e.metaKey || e.altKey || composing(e)) return;
  const at = (scrim.getRootNode() as Document | ShadowRoot).activeElement; // a lightbox may be in a shadow root
  // a menu or list floating over the dialog (a portal) takes its own Tab
  if (at && !scrim.contains(at) && at.closest("[data-own-keys]")) return;
  const to = tabTarget(tabbables(scrim), at, e.shiftKey, toastKeys());
  if (!to) return;
  e.preventDefault();
  to.focus();
};

/** Whether the keys may go back to `to` as the window that holds `from` closes: never out of a dialog that stays on top,
 *  nor, from one that did, to what lies under the window now on top. */
export function keysMayReturn(from: Element | null | undefined, to: Element): boolean {
  const top = open[open.length - 1];
  return !top || top.contains(to) || !(stays(top) || stays(from?.closest(".dialog-scrim")));
}

/** What had the keys last in the dialog that stays on top. */
let kept: HTMLElement | undefined;
// A dialog that opens beneath it takes none: not by itself (useFocusReturn), nor by a field of its own that asks for
// them (autoFocus, an effect). What floats over the page (a menu, the toasts, the docs window) takes them as ever.
const onFocus = (e: FocusEvent) => {
  const top = open[open.length - 1];
  if (!stays(top)) return;
  const to = e.target as HTMLElement;
  if (top.contains(to)) kept = to;
  else if (to.closest(".dialog-scrim")) {
    if (kept && top.contains(kept)) kept.focus({ preventScroll: true });
    if (!top.contains(document.activeElement))
      top.querySelector<HTMLElement>(".dialog")?.focus({ preventScroll: true });
  }
};

/** While the calling dialog is mounted: its scrim is the topmost, or under those that stay on top, Tab stays in the
 *  topmost, and the reload is off. A layout effect, as `useDismiss`'s: the list is right as soon as the page is. */
export function useModal(scrim: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = scrim.current;
    if (!el) return;
    // a dialog inside another (rendered in its children) mounts first, yet is the one over it
    const inner = open.filter((o) => el.contains(o));
    for (const o of inner) open.splice(open.indexOf(o), 1);
    // a dialog opens beneath one that stays on top, unless it is inside it
    const staying =
      el.classList.contains("dialog-scrim") && !stays(el) ? open.findIndex((o) => stays(o) && !o.contains(el)) : -1;
    open.splice(staying < 0 ? open.length : staying, 0, el, ...inner);
    ownToasts();
    if (open.length === 1) {
      document.addEventListener("keydown", onKey, true);
      document.addEventListener("focusin", onFocus, true);
    }
    return () => {
      const i = open.indexOf(el);
      if (i >= 0) open.splice(i, 1);
      ownToasts();
      if (open.length) return;
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocus, true);
      kept = undefined;
    };
  }, [scrim]);
}
