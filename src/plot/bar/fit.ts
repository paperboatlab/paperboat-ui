// What of a plot's row and bar fits (PlotHead, PlotBar), from measured widths.

/** How many of `widths`, in order, fit in `room` with `gap` between them: all of them, or as many as leave room after
 *  them for the "N more" key, `more` wide. */
export function fitCount(widths: readonly number[], gap: number, room: number, more: number): number {
  const all = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, widths.length - 1);
  if (all <= room + 0.5) return widths.length;
  let used = more,
    n = 0;
  while (n < widths.length - 1 && used + widths[n] + gap <= room + 0.5) used += widths[n++] + gap;
  return n;
}

/** The bar's steps as it runs out of room, in order, each with what the ones before did:
 *  1 the words of Move, Zoom and Fit and "Trigger: " go, 2 those of Freeze and Measure, 3 the view and the time shown
 *  move into More, 4 Move | Zoom and Measure, 5 the trigger's chip, 6 Freeze and Fit. */
export const LEVELS = 6;

/** A level as the bar's `data-fold`: every step taken, "1 2 3" for 3. */
export const foldAttr = (level: number) => Array.from({ length: level }, (_, i) => i + 1).join(" ");

/** The head's steps before a signal waits behind "N more": Add signal's words go, the state's word (its dot stays),
 *  then the numbers. As the head's `data-fold`. */
export const HEAD_STEPS = ["", "add", "add state", "add state values"] as const;
