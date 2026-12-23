import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { dismissOnEscape, dismissOnPress, layerAt, type DismissLayer, type DismissOptions } from "./dismissModel.ts";
import { topModal } from "./modal.ts";

const layers: DismissLayer[] = [];
let listening = false;

const onPointerDown = (event: PointerEvent) => {
  if (event.button !== 0) return; // primary button, touch or pen; a right-click leaves it open
  for (const i of dismissOnPress(layers, event.target)) layers[i].close("outside");
};

const onKeyDown = (event: KeyboardEvent) => {
  if (event.key !== "Escape" || event.isComposing) return;
  const i = dismissOnEscape(layers, event.target);
  if (i === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  layers[i].close("escape");
};

function listen() {
  if (listening) return;
  listening = true;
  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("keydown", onKeyDown, true);
}

function unlisten() {
  if (!listening) return;
  listening = false;
  document.removeEventListener("pointerdown", onPointerDown, true);
  document.removeEventListener("keydown", onKeyDown, true);
}

/**
 * Dismiss a floating surface the same way everywhere: a primary press outside `ref`, or
 * Escape when it is the topmost surface. `triggerRef` is the control that opened it; a press
 * there is left alone, so its click still toggles instead of closing and reopening. Pass
 * `outside: false` for a dialog that must wait for a choice; it then also shields what is
 * under it from outside presses.
 */
export function useDismiss(
  ref: RefObject<HTMLElement | null>,
  onClose: (reason: "outside" | "escape") => void,
  // biome-ignore lint/suspicious/noShadowRestrictedNames: `escape` is the option's public name; the global is never used here
  { enabled = true, outside = true, escape = true, triggerRef, counts, over, under = false }: DismissOptions = {},
) {
  const close = useRef(onClose);
  const counted = useRef(counts);
  useLayoutEffect(() => {
    close.current = onClose;
    counted.current = counts;
  });

  // A layout effect, so the stack changes as the page does. A passive one runs some time later when a window is closed or
  // opened from awaited work: the one that had gone still took the next Escape (paperboat#788).
  useLayoutEffect(() => {
    if (!enabled || typeof document === "undefined") return;
    const within = (element: { current: HTMLElement | null }) => (target: EventTarget | null) =>
      !!target && target instanceof Node && !!element.current?.contains(target);
    const layer: DismissLayer = {
      contains: within(ref),
      trigger: triggerRef ? within(triggerRef) : undefined,
      outside,
      escape,
      over,
      counts: (target) => counted.current?.(target) ?? true,
      close: (reason) => close.current(reason),
    };
    layers.splice(layerAt(layers, under), 0, layer);
    listen();
    return () => {
      const i = layers.indexOf(layer);
      if (i >= 0) layers.splice(i, 1);
      if (!layers.length) unlisten();
    };
  }, [enabled, ref, triggerRef, outside, escape, over, under]);
}

/** The key a window opens on: the primary one, else its first action that isn't red (a confirm of a danger key opens
 *  on Cancel, so Enter never deletes), else any button that isn't; never the head's × before the actions, and never a
 *  red key (querySelector with a list takes the first in the document, which the × was). */
const firstKey = (root: HTMLElement) =>
  root.querySelector<HTMLElement>("button.primary:not(:disabled)") ??
  root.querySelector<HTMLElement>(".dialog-actions button:not(:disabled, .danger)") ??
  root.querySelector<HTMLElement>("button:not(:disabled, .danger)") ??
  root.querySelector<HTMLElement>("button");

/**
 * Focus for a window floating over the page: on open, its first button (the primary
 * `button.primary` before the rest) when `root` is given, unless the window already put focus inside
 * itself (an input it selects), or the element `first` (a selector) names; on close, back to what had focus when it opened,
 * and if that has gone, to the dialog still open below. The opener is read while rendering, before the window's own effects
 * move focus.
 */
export function useFocusReturn(root?: RefObject<HTMLElement | null>, first?: string) {
  const opener = useRef<{ root?: RefObject<HTMLElement | null>; el: HTMLElement | null } | null>(null);
  if (!opener.current || opener.current.root !== root) {
    opener.current = {
      root,
      el: typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null),
    };
  }
  useEffect(() => {
    const el = root?.current;
    const named = first ? el?.querySelector<HTMLElement>(first) : null;
    if (named) {
      named.focus();
      if (named instanceof HTMLInputElement || named instanceof HTMLTextAreaElement) named.select();
    } else if (el && !el.contains(document.activeElement)) firstKey(el)?.focus();
    const before = opener.current?.el;
    return () => {
      if (before?.isConnected) before.focus?.();
      // the opener gone as well (a menu's row, a key the work took away): the dialog below takes the focus
      const below = topModal();
      const at = document.activeElement;
      if (below && (!at || at === document.body)) firstKey(below)?.focus();
    };
  }, [root, first]);
}
