// The Scope's plain range maths: the time span it shows of a run, a y scale's range (log kept positive), a lane's
// range and its round ticks. Numbers in, numbers out; the plot's interaction on a canvas is src/plot/core/interact.ts.

const LOG_MIN_BOUND = 1e-30;
const LOG_MAX_BOUND = 1e30;

/**
 * The time span a Scope shows of a run whose samples cover `b`. With a `window`, it shows the last `window` s while
 * the run is live, in replay (ending at the playhead, as Simulink's Scope does) and for the FFT (the segment it
 * analyses). A finished run, and a Scope without a window, show the whole run (simplicial#206).
 */
export function timeSpan(
  b: [number, number],
  window: number | undefined,
  at: { live: boolean; replay?: boolean; fft: boolean },
): [number, number] {
  return window && (at.live || at.replay || at.fft) ? [b[1] - window, b[1]] : b;
}

/** The narrowest x range uPlot sets. Under it `setScale` does nothing, and as a redraw sets the range the scale has, a
 * plot once drawn narrower never draws again (simplicial#594). */
export const LEAST_X = 1e-16;

/** Whether a range is wide enough to draw: at least `least`, and not lost in the rounding of its own numbers (uPlot's
 * ticks would never reach the end). */
export function isDrawable(lo: number, hi: number, least = 0): boolean {
  const width = Math.abs(hi - lo);
  return Number.isFinite(width) && width > 0 && width >= Math.max(least, 1e-12 * Math.max(Math.abs(lo), Math.abs(hi)));
}

/** An x range uPlot can draw: `r` itself when it is wide enough, else room around its one value (a run of zero length,
 * a first sample alone, a replay's playhead at the start): a second on from a `time`, 1 to each side of a `value`, a
 * decade to each side on a `log` scale. */
export function drawableX(r: [number, number], kind: "time" | "value" | "log"): [number, number] {
  const [lo, hi] = r;
  if (isDrawable(lo, hi, LEAST_X)) return r;
  if (kind === "log") return lo > 0 && Number.isFinite(lo) ? [lo / 10, lo * 10] : [1, 10];
  if (!Number.isFinite(lo)) return [0, 1];
  const room = Math.max(1, Math.abs(lo) * 1e-9);
  return kind === "time" ? [lo, lo + room] : [lo - room, lo + room];
}

/** Compute `[min, max]` for a Y scale, keeping log-scale bounds strictly positive so uPlot ticks terminate. */
export function yScaleRange(
  min: number | null,
  max: number | null,
  opts?: { log?: boolean; view?: [number, number] | null },
): [number, number] {
  const log = !!opts?.log;
  const view = opts?.view;
  if (view && Number.isFinite(view[0]) && Number.isFinite(view[1]) && view[0] < view[1] && (!log || view[0] > 0)) {
    return log ? [Math.max(view[0], LOG_MIN_BOUND), Math.min(view[1], LOG_MAX_BOUND)] : view;
  }
  if (log) {
    if (min === null || max === null || !Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= 0) {
      return [0.1, 10];
    }
    if (min === max) {
      return [Math.max(min / 10, LOG_MIN_BOUND), Math.min(max * 10, LOG_MAX_BOUND)];
    }
    const factor = 10 ** ((Math.log10(max) - Math.log10(min)) * 0.08);
    const lo = Math.max(min / factor, LOG_MIN_BOUND);
    const hi = Math.min(max * factor, LOG_MAX_BOUND);
    return lo < hi ? [lo, hi] : [lo / 10, lo * 10];
  }
  if (min === null || max === null || !Number.isFinite(min) || !Number.isFinite(max)) return [-1, 1];
  if (!isDrawable(min, max)) return drawableX([min, min], "value");
  const pad = (max - min) * 0.08;
  return [min - pad, max + pad];
}

/** The room between two lanes, as a fraction of a lane. */
const LANE_GAP = 0.2;

/** How high each of `n` lanes is in a plot `height` high, and how far apart they start. */
export const laneHeight = (height: number, n: number) => height / (n + (n - 1) * LANE_GAP);
export const lanePitch = (height: number, n: number) => laneHeight(height, n) * (1 + LANE_GAP);

/**
 * A lane's y range (REBRAND: the Scope in lanes, one per unit): lane `i` of `n`, top first, shows
 * its data `[lo, hi]` in its own band of the plot. The range is stretched so the bands stack, `gap`
 * (a fraction of a lane) apart.
 */
export function laneRange(lo: number, hi: number, i: number, n: number, gap = LANE_GAP): [number, number] {
  if (n < 2) return [lo, hi];
  const step = (hi - lo) * (1 + gap);
  return [lo - (n - 1 - i) * step, hi + i * step];
}

/** The digits a tick is kept to, past which it is rounding dust: 12, more where the step is that small beside them. */
export const tickDigits = (lo: number, hi: number, step: number) =>
  Math.min(15, Math.max(12, Math.ceil(Math.log10(Math.max(Math.abs(lo), Math.abs(hi)) / step)) + 3));

/** A few round ticks across `[lo, hi]` (steps of 1, 2 or 5 × 10ⁿ): a lane's labels and grid. */
export function laneTicks(lo: number, hi: number, count = 3): number[] {
  if (!(hi > lo)) return [];
  const raw = (hi - lo) / count,
    mag = 10 ** Math.floor(Math.log10(raw)),
    f = raw / mag;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step)
    out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(tickDigits(lo, hi, step)));
  return out;
}
