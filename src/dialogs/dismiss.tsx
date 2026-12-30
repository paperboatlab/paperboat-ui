import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { dismissOnEscape, dismissOnPress, layerAt, type DismissLayer, type DismissOptions } from "./dismissModel.ts";
import { firstKey, focusBackTo, focusPlace } from "./focusBack.ts";
import { composing } from "../controls/composing.ts";
import { keysMayReturn } from "./modal.ts";

const layers: DismissLayer[] = [];
let listening = false;

const onPointerDown = (event: PointerEvent) => {
  if (event.button !== 0) return; // primary button, touch or pen; a right-click leaves it open
  for (const i of dismissOnPress(layers, event.target)) layers[i].close("outside");
};

const onKeyDown = (event: KeyboardEvent) => {
  if (event.key !== "Escape" || composing(event)) return;
  const i = dismissOnEscape(layers, event.target);
  if (i === undefined) return;
  event.preventDefault();
  event.stopPropagation();
  layers[i].close("escape");
};

/** Whether a press landed in a surface open over `under` (a menu, a popover, a dialog that doesn't hold it): for what
 *  folds on a press elsewhere without being a surface itself (VariableRow). */
export const pressedOver = (target: EventTarget | null, under: Node) =>
  layers.some((l) => l.contains(target) && !l.contains(under));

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
    const box = ref.current,
      scrim = box?.closest(".dialog-scrim");
    const layer: DismissLayer = {
      contains: within(ref),
      trigger: triggerRef ? within(triggerRef) : undefined,
      outside,
      escape,
      over,
      onTop: !!box?.parentElement?.classList.contains("on-top"), // the window itself, not what lies in it
      counts: (target) => counted.current?.(target) ?? true,
      close: (reason) => close.current(reason),
    };
    layers.splice(layerAt(layers, under, scrim ? box : null), 0, layer);
    listen();
    return () => {
      const i = layers.indexOf(layer);
      if (i >= 0) layers.splice(i, 1);
      if (!layers.length) unlisten();
    };
  }, [enabled, ref, triggerRef, outside, escape, over, under]);
}

/**
 * Focus for a window floating over the page: on open, its first button (the primary
 * `button.primary` before the rest) when `root` is given, unless the window already put focus inside
 * itself (an input it selects), or the element `first` (a selector) names; on close, back to what had focus when it opened,
 * and if that has gone, to what is still there under it (focusBack.ts). The opener is read while rendering, before the
 * window's own effects move focus.
 */
export function useFocusReturn(root?: RefObject<HTMLElement | null>, first?: string) {
  const opener = useRef<{ root?: RefObject<HTMLElement | null>; place: HTMLElement[] } | null>(null);
  if (!opener.current || opener.current.root !== root) opener.current = { root, place: focusPlace() };
  useEffect(() => {
    const el = root?.current;
    const named = first ? el?.querySelector<HTMLElement>(first) : null;
    if (named) {
      named.focus();
      if ("select" in named) (named as HTMLInputElement).select(); // a field: typing replaces what is in it
    } else if (el && !el.contains(document.activeElement)) firstKey(el)?.focus();
    const place = opener.current?.place ?? [];
    return () => {
      if (place[0]?.isConnected && keysMayReturn(el, place[0])) place[0].focus();
      focusBackTo(place);
    };
  }, [root, first]);
}
