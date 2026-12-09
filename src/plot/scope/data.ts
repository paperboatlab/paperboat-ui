// What the Scope plots in each mode: the time window (the user's, the trigger's, a window following the run, or the
// whole run), and uPlot's data for time (one table a channel, joined), xy (the first channel is x) and fft (each
// channel's spectrum over the window, its peak kept for the legend).
import uPlot from "uplot";
import { timeSpan } from "../../scope/interact.ts";
import { findTrigger, spectrum } from "../../scope/math.ts";
import type { ScopeChannel, ScopeMode, TimeSpanMode, Trigger } from "./types.ts";

/** A channel shown, and k, its place in the Scope's channels (its colour and dash). */
export type Shown = { c: ScopeChannel; k: number };

/** The first and last time over the shown channels; null before the first sample. */
export function channelBounds(shown: readonly Shown[]): [number, number] | null {
  let t0 = Infinity,
    t1 = -Infinity;
  for (const { c } of shown) {
    if (!c.buf.times.length) continue;
    t0 = Math.min(t0, c.buf.times[0]);
    t1 = Math.max(t1, c.buf.times[c.buf.times.length - 1]);
  }
  return Number.isFinite(t0) ? ([t0, t1] as [number, number]) : null;
}

export type XRangeInput = {
  shown: readonly Shown[];
  channels: readonly ScopeChannel[];
  mode: ScopeMode;
  /** Frozen by the user, or not live. */
  frozen: boolean;
  /** The x the user zoomed or panned to. */
  viewX: [number, number] | null;
  /** The window that follows a live run, in seconds. */
  window: number | undefined;
  timeSpanMode: TimeSpanMode;
  trigger: Trigger | undefined;
  live: boolean;
  replay: boolean;
  /** The trigger time last found. */
  triggered: number | null;
  /** A trigger found at another time than `triggered`. */
  onTriggered: (t: number) => void;
  /** A single trigger found on a live run: it freezes. */
  onSingle: () => void;
};

/** The time window to show; null before the first sample. */
export function scopeXRange(o: XRangeInput): [number, number] | null {
  const b = channelBounds(o.shown);
  if (!b) return null;
  if (o.frozen && o.viewX) return o.viewX;
  const W = o.window ?? (o.timeSpanMode === "tracking" ? 10 : undefined);
  const trig = o.trigger;
  if (trig && o.mode === "time") {
    const src = o.channels.find((c) => c.id === trig.source);
    const width = W ?? Math.max((b[1] - b[0]) / 4, 1e-6);
    const pos = (trig.position ?? 10) / 100;
    if (src) {
      const T = findTrigger(src.buf.times, src.buf.values, trig.level, trig.edge ?? "rising", b[1] - (1 - pos) * width);
      if (T !== null) {
        if (T !== o.triggered) queueMicrotask(() => o.onTriggered(T));
        if (trig.single && o.live) queueMicrotask(o.onSingle);
        return [T - pos * width, T + (1 - pos) * width];
      }
    }
    return o.viewX ?? [b[1] - width, b[1]];
  }
  return o.timeSpanMode === "tracking" ? timeSpan(b, W, { live: o.live, replay: o.replay, fft: o.mode === "fft" }) : b;
}

/** uPlot's data for `mode`; `range` is the window (fft takes its spectrum over it), `peaks` gets each peak (Hz). */
export function scopeData(
  mode: ScopeMode,
  shown: readonly Shown[],
  range: () => [number, number] | null,
  peaks: Map<string, number>,
): uPlot.AlignedData {
  if (mode === "xy") {
    const [first, ...rest] = shown;
    const x = first ? Array.from(first.c.buf.values) : [];
    return [
      null,
      ...rest.map(({ c }) => [x.slice(0, c.buf.values.length), Array.from(c.buf.values).slice(0, x.length)]),
    ] as unknown as uPlot.AlignedData;
  }
  if (mode === "fft") {
    const [a, b] = range() ?? [-Infinity, Infinity];
    const tables = shown.map(({ c }) => {
      const t = c.buf.times,
        v = c.buf.values;
      let i0 = 0,
        i1 = c.buf.times.length;
      while (i0 < i1 && t[i0] < a) i0++;
      while (i1 > i0 && t[i1 - 1] > b) i1--;
      const dt = i1 - i0 > 1 ? (t[i1 - 1] - t[i0]) / (i1 - i0 - 1) : 0;
      const s = spectrum(Array.from(v).slice(i0, i1), dt);
      let best = -1;
      s.db.forEach((y, j) => (best < 0 || y > s.db[best]) && (best = j));
      if (best >= 0) peaks.set(c.id, s.f[best]);
      return [s.f, s.db] as uPlot.AlignedData;
    });
    return tables.length ? uPlot.join(tables) : [[]];
  }
  const tables = shown.map(({ c }) => [c.buf.times, c.buf.values] as unknown as uPlot.AlignedData);
  if (tables.length === 1) return [Array.from(shown[0].c.buf.times), Array.from(shown[0].c.buf.values)];
  return tables.length ? uPlot.join(tables) : [[]];
}
