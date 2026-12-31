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
  /** Which presses outside close it; another leaves it and goes on to the layers under it. Default: every one. */
  counts?: (target: EventTarget | null) => boolean;
  /** A window that stays over a surface opened before or after it (`under`), and takes Escape first. */
  over?: boolean;
  /** A dialog that stays on top (Dialog's `onTop`): one opened after it, and what lies in that, is beneath it. */
  onTop?: boolean;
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
  /** Which presses outside close it (the file preview: only those on the main view). Default: every one. */
  counts?: (target: EventTarget | null) => boolean;
  /** Stays over the surfaces marked `under`, whichever opened first. */
  over?: boolean;
  /** Opens beneath an `over` window already there (a file list beside the file preview). */
  under?: boolean;
};

/** Marks a list that floats out of its field's surface (a portal): a press on it is inside that surface. */
export const FLOATS_FROM_FIELD = "data-floats-from-field";

/** A press that is no surface's business, wherever in the page it lands: on a list a field floats out (picking from it
 *  must not close the card it is on: ParamField's variables are portaled to the body so the canvas can't clip them), on
 *  a toast (it lies over whatever is open, so closing one, or using its key, closes nothing under it: paperboat-ui#473,
 *  a failed Save's toast, closed, asked the picture editor to discard) or in a window read beside the work (the docs,
 *  DocsWindow: moving or sizing it leaves what is open). */
export const passesSurfacesBy = (target: EventTarget | null) =>
  [`[${FLOATS_FROM_FIELD}]`, ".toasts", "[data-beside]"].some((s) => (target as Element | null)?.closest?.(s));

/** Where a new layer goes: on top, but an `under` one below an `over` window, and one in a dialog (`inDialog`, its box)
 *  below a dialog that stays on top and doesn't hold it. */
export function layerAt(open: readonly DismissLayer[], under: boolean, inDialog: EventTarget | null = null): number {
  const above = open.findIndex((l) => (under && l.over) || (!!inDialog && l.onTop && !l.contains(inDialog)));
  return above < 0 ? open.length : above;
}

/**
 * The layers an outside press closes, topmost first. Scanning stops at the surface the
 * press landed in, so pressing a parent surface closes only the surfaces above it, and
 * pressing a toggle leaves that surface to the toggle's own click. A layer that opts out
 * of outside dismissal is a barrier: nothing under it closes.
 */
export function dismissOnPress(open: readonly DismissLayer[], target: EventTarget | null): number[] {
  // A press that may start dragging something (a variable from the sheet) onto a surface keeps it open.
  if ((target as Element | null)?.closest?.('[draggable="true"]')) return [];
  if (passesSurfacesBy(target)) return [];
  const closing: number[] = [];
  for (let i = open.length - 1; i >= 0; i--) {
    const layer = open[i];
    if (layer.contains(target) || layer.trigger?.(target)) break;
    if (layer.counts && !layer.counts(target)) continue;
    if (!layer.outside) break;
    closing.push(i);
  }
  return closing;
}

/** The layer Escape closes: only the topmost, never a dialog under it. Escape in a field whose list is open
 *  (a combobox, `aria-expanded`) is the field's: it closes that list, and the surface stays. So is the one in a find
 *  field with typed words in it (FindField, `data-takes-escape`): it takes them out. */
export function dismissOnEscape(open: readonly DismissLayer[], target: EventTarget | null = null): number | undefined {
  const t = target as Element | null;
  if (t?.getAttribute?.("aria-autocomplete") && t.getAttribute("aria-expanded") === "true") return undefined;
  if (t?.getAttribute?.("data-takes-escape")) return undefined;
  const top = open.length - 1;
  return top >= 0 && open[top].escape ? top : undefined;
}
