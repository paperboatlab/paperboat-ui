/** A floating surface that a press outside it, or Escape, can dismiss. */
export type DismissLayer = {
  /** Whether a press landed inside this surface. */
  contains: (target: EventTarget | null) => boolean;
  /** Whether a press landed on the control that toggles this surface. */
  trigger?: (target: EventTarget | null) => boolean;
  /** Close on a press outside. A layer that opts out also shields the layers under it. */
  outside: boolean;
  /** Close on Escape. */
  escape: boolean;
  close: (reason: "outside" | "escape") => void;
};

export type DismissOptions = {
  /** Register while true; false while the surface is closed. Default true. */
  enabled?: boolean;
  /** Close on a press outside. Alert dialogs set false. Default true. */
  outside?: boolean;
  /** Close on Escape. Default true. */
  escape?: boolean;
  /** The control that opens the surface: a press on it is left to that control. */
  triggerRef?: { current: HTMLElement | null };
};

/**
 * The layers an outside press closes, topmost first. Scanning stops at the surface the
 * press landed in, so pressing a parent surface closes only the surfaces above it, and
 * pressing a toggle leaves that surface to the toggle's own click. A layer that opts out
 * of outside dismissal is a barrier: nothing under it closes.
 */
export function dismissOnPress(open: readonly DismissLayer[], target: EventTarget | null): number[] {
  // A press that may start dragging something (a variable from the sheet) onto a surface keeps it open.
  if ((target as Element | null)?.closest?.('[draggable="true"]')) return [];
  // A press on a list a field floats out of its surface (ParamField's variables, portaled to the body so the
  // canvas can't clip it) is a press in that field's surface: picking from it must not close the card it is on.
  if ((target as Element | null)?.closest?.(`[${FLOATS_FROM_FIELD}]`)) return [];
  const closing: number[] = [];
  for (let i = open.length - 1; i >= 0; i--) {
    const layer = open[i];
    if (layer.contains(target) || layer.trigger?.(target)) break;
    if (!layer.outside) break;
    closing.push(i);
  }
  return closing;
}

/** Marks a list that floats out of its field's surface (a portal): a press on it is inside that surface. */
export const FLOATS_FROM_FIELD = "data-floats-from-field";

/** The layer Escape closes: only the topmost, never a dialog under it. Escape in a field whose list is open
 *  (a combobox, `aria-expanded`) is the field's: it closes that list, and the surface stays. */
export function dismissOnEscape(open: readonly DismissLayer[], target: EventTarget | null = null): number | undefined {
  const t = target as Element | null;
  if (t?.getAttribute?.("aria-autocomplete") && t.getAttribute("aria-expanded") === "true") return undefined;
  const top = open.length - 1;
  return top >= 0 && open[top].escape ? top : undefined;
}
