// The time window of a live plot (Results format, "Modes": trigger for live runs; stage 7), pure: what a plot shows of
// a run while it runs, at a replay's playhead and once it ended. Tracking shows the last `window` seconds, sliding
// with the run (or with the playhead: the run is cut there, so its end is the playhead); squishing shows the whole run
// so far, squeezed as it grows. A trigger holds a window still around the last edge of its source that crossed its
// level, at `position` percent of the window; a single trigger stops the run's following once it fired. A finished
// run shows whole, except for the fft, which analyses the last window. The Scope's rules (simplicial#206), now the
// plot's.
import { findTrigger } from "../../scope/math.ts";
import { lowerBound, type MinMax } from "../core/thin.ts";

export type Range = [number, number];

/** How a live window follows the run: the last `window` seconds, or the whole run squeezed. */
export type LiveSpan = "tracking" | "squishing";

/** An edge trigger: when `source` crosses `level` going up (rising) or down (falling), the window holds there, the
 * crossing at `position` percent across it (10 by default). `single` fires once and then holds. */
export type LiveTrigger = {
  source: string;
  level: number;
  edge?: "rising" | "falling";
  position?: number;
  single?: boolean;
};

/** A tracking window with none given: 10 s. */
export const DEFAULT_WINDOW = 10;

/** The window a live plot follows by: given, else tracking's 10 s, else none (squishing). */
export const windowOf = (span: LiveSpan, window?: number) =>
  window ?? (span === "tracking" ? DEFAULT_WINDOW : undefined);

/** The last edge of `src` across `level` at or before `before`, searched from a little before the window it would
 * show (a run's whole history only while armed and nothing is found there): a long run triggers as fast as a short
 * one. Null when it never crossed. `after`: only an edge later than this, for a trigger armed again. */
export function lastTrigger(
  src: MinMax,
  trigger: LiveTrigger,
  before: number,
  width: number,
  after = -Infinity,
): number | null {
  const { t, v, n } = src;
  if (!n) return null;
  const edge = trigger.edge ?? "rising";
  const scan = (from: number) => {
    const sub = (a: ArrayLike<number>) =>
      a instanceof Float64Array ? a.subarray(from, n) : Array.prototype.slice.call(a, from, n);
    return findTrigger(sub(t), sub(v), trigger.level, edge, before);
  };
  const first = after > -Infinity ? Math.max(0, lowerBound(t, after, 0, n) - 1) : 0;
  const near = Math.max(first, lowerBound(t, before - 4 * width, 0, n) - 1);
  const at = scan(near) ?? (near > first ? scan(first) : null);
  return at !== null && at > after ? at : null;
}

export type LiveRangeInput = {
  /** The run's first and last time over the shown traces (the playhead's, in replay); null before a sample. */
  bounds: Range | null;
  span: LiveSpan;
  window?: number;
  /** The run goes on. */
  running: boolean;
  /** At a replay's playhead. */
  replay?: boolean;
  /** The fft's segment: the last window even of a finished run. */
  fft?: boolean;
  trigger?: LiveTrigger;
  /** A single trigger armed again: the time it was, so the edge it has fired at doesn't fire it once more. */
  after?: number;
  /** The trigger's source trace, when shown. */
  source?: MinMax | null;
  /** The window last shown, held while the trigger is armed and nothing has crossed. */
  held?: Range | null;
};

/** What a live plot shows: its x range (null before the first sample), and the trigger's time when one fired. */
export function liveRange(o: LiveRangeInput): { x: Range | null; triggered: number | null } {
  const b = o.bounds;
  if (!b) return { x: null, triggered: null };
  const W = windowOf(o.span, o.window);
  if (o.trigger && !o.fft) {
    const width = W ?? Math.max((b[1] - b[0]) / 4, 1e-6);
    const pos = (o.trigger.position ?? 10) / 100;
    const T = o.source ? lastTrigger(o.source, o.trigger, b[1] - (1 - pos) * width, width, o.after) : null;
    if (T !== null) return { x: [T - pos * width, T + (1 - pos) * width], triggered: T };
    return { x: o.held ?? [b[1] - width, b[1]], triggered: null };
  }
  if (o.span === "tracking" && W && (o.running || o.replay || o.fft)) return { x: [b[1] - W, b[1]], triggered: null };
  return { x: b, triggered: null };
}

/** The live state a plot's status says: following the run, held by the user, armed or fired, or a finished result. */
export type LiveStatus = "live" | "frozen" | "armed" | "triggered" | "result";

export function liveStatus(o: {
  running: boolean;
  frozen: boolean;
  trigger?: LiveTrigger;
  triggered: number | null;
}): LiveStatus {
  if (!o.running) return "result";
  if (o.frozen) return "frozen";
  if (o.trigger) return o.triggered === null ? "armed" : "triggered";
  return "live";
}
