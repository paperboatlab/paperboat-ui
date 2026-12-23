// What a modal dialog needs besides its scrim (paperboat-ui#387, found in Simplicial's Save results): Tab goes round
// inside the topmost dialog instead of out to the page; the app's shortcuts (`useShortcuts`) and the browser's reload
// (Ctrl R, Cmd R, F5) are off while one is open. Dialog registers its scrim with `useModal`, the command search its box;
// the rest asks `dialogOpen()`.
import { useLayoutEffect, type RefObject } from "react";
import { commandKey } from "../commands/keys.ts";

const TABBABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The open dialogs' scrims, the topmost last. */
const open: HTMLElement[] = [];

/** True while a Dialog is open: the app's shortcuts run nothing then. */
export const dialogOpen = (): boolean => open.length > 0;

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

/** Where Tab (or Shift Tab, `back`) must go from `at` among `list` to stay inside: the first or last at an end, or
 *  from something not in the list; `undefined` when the browser's own step stays inside. */
export function tabTarget<T>(list: readonly T[], at: unknown, back: boolean): T | undefined {
  if (!list.length) return undefined;
  const i = list.indexOf(at as T);
  if (i < 0) return back ? list[list.length - 1] : list[0];
  if (!back && i === list.length - 1) return list[0];
  if (back && i === 0) return list[list.length - 1];
  return undefined;
}

/** Ctrl R, Cmd R and F5: the browser's reload. */
export const isReload = (e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">) =>
  e.key === "F5" || (commandKey(e) && !e.altKey && e.key.toLowerCase() === "r");

const onKey = (e: KeyboardEvent) => {
  const scrim = open[open.length - 1];
  if (!scrim) return;
  if (isReload(e)) return e.preventDefault();
  if (e.key !== "Tab" || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  const at = (scrim.getRootNode() as Document | ShadowRoot).activeElement; // a lightbox may be in a shadow root
  // a menu or list floating over the dialog (a portal) takes its own Tab
  if (at && !scrim.contains(at) && at.closest("[data-own-keys]")) return;
  const to = tabTarget(tabbables(scrim), at, e.shiftKey);
  if (!to) return;
  e.preventDefault();
  to.focus();
};

/** While the calling dialog is mounted: its scrim is the topmost, Tab stays in it, and the reload is off. A layout effect,
 *  as `useDismiss`'s: the list is right as soon as the page is. */
export function useModal(scrim: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = scrim.current;
    if (!el) return;
    // a dialog inside another (rendered in its children) mounts first, yet is the one over it
    const inner = open.filter((o) => el.contains(o));
    for (const o of inner) open.splice(open.indexOf(o), 1);
    open.push(el, ...inner);
    if (open.length === 1) document.addEventListener("keydown", onKey, true);
    return () => {
      const i = open.indexOf(el);
      if (i >= 0) open.splice(i, 1);
      if (!open.length) document.removeEventListener("keydown", onKey, true);
    };
  }, [scrim]);
}
