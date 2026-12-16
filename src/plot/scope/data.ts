// What the Scope reads of its channels beside the screen (ResultsPlot draws them): the first and last time over the
// shown ones, and each one's FFT peak over the window the spectrum takes, for the legend.
import { timeSpan } from "../../scope/interact.ts";
import { spectrum } from "../../scope/math.ts";
import type { ScopeChannel } from "./types.ts";

/** A channel shown, and k, its place in the Scope's channels (its colour and dash). */
export type Shown = { c: ScopeChannel; k: number };

/** How far a channel's values reach, end to end: the digits its readout at a cursor needs. */
export function valueSpan(values: ArrayLike<number>): number | undefined {
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    if (values[i] < lo) lo = values[i];
    if (values[i] > hi) hi = values[i];
  }
  return hi > lo ? hi - lo : undefined;
}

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

/** Each shown channel's highest FFT peak (Hz) over the window the spectrum takes: the last `window` seconds (a
 * tracking Scope's), else the whole run. */
export function scopePeaks(
  shown: readonly Shown[],
  window: number | undefined,
  at: { live: boolean; replay: boolean },
): Map<string, number> {
  const out = new Map<string, number>();
  const b = channelBounds(shown);
  if (!b) return out;
  const [a, z] = timeSpan(b, window, { ...at, fft: true });
  for (const { c } of shown) {
    const t = c.buf.times;
    let i0 = 0,
      i1 = t.length;
    while (i0 < i1 && t[i0] < a) i0++;
    while (i1 > i0 && t[i1 - 1] > z) i1--;
    const dt = i1 - i0 > 1 ? (t[i1 - 1] - t[i0]) / (i1 - i0 - 1) : 0;
    const s = spectrum(Array.from(c.buf.values).slice(i0, i1), dt);
    let best = -1;
    s.db.forEach((y, j) => (best < 0 || y > s.db[best]) && (best = j));
    if (best >= 0) out.set(c.id, s.f[best]);
  }
  return out;
}
