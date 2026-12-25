// The Scope's channels as a live source (stage 7: the Scope is ResultsPlot in live mode): a signal a channel, each on a
// table of its own (a channel has its own times), fed from the channels' buffers as their version ticks. A buffer that
// still holds every sample read before, times and values, appends what came after them; any other is replaced (a new
// run, a host's thinning, a replay's playhead moved back). The samples themselves are compared: a host may hand the
// same arrays filled anew, or another object over the same ones. New channels (another id, label or unit) make a new
// source. Running follows the Scope's `live`; at a replay's playhead the channels are already cut there, and the source
// is cut at their end, so the window ends there.
import type { TomlTable } from "../../pbr/manifest.ts";
import { LiveResults } from "../../results/resultsLive.ts";
import type { ScopeChannel } from "./types.ts";

/** A channel's table: `c` and its place among the Scope's channels. */
export const tableOf = (k: number) => `c${k}`;

/** The manifest of a source for these channels: a table and a signal each, its id the channel's; the scope's name its
 * title (what the plot's exports are named for). */
export function scopeManifest(channels: readonly ScopeChannel[], name?: string): TomlTable {
  return {
    ...(name ? { title: name } : {}),
    results: {
      run: { status: "running" },
      table: channels.map((_, k) => ({ id: tableOf(k), kind: "variable" })),
      signal: channels.map((c, k) => ({
        id: c.id,
        table: tableOf(k),
        name: c.label,
        ...(c.unit ? { unit: c.unit } : {}),
      })),
    },
  };
}

/** A channel's least and greatest value, over its first `n` samples. */
type Reach = { n: number; lo: number; hi: number };

export class ScopeSource {
  #results: LiveResults | null = null;
  #shape = "";
  /** How many samples of each channel were read: the source holds those. */
  #read: number[] = [];
  #reach: Reach[] = [];

  /** The source with the channels' samples as they are now. */
  sync(channels: readonly ScopeChannel[], live: boolean, replay: boolean, name?: string): LiveResults {
    const shape = JSON.stringify([name ?? "", ...channels.map((c) => [c.id, c.label, c.unit ?? ""])]);
    if (!this.#results || shape !== this.#shape) {
      this.#results = new LiveResults(scopeManifest(channels, name));
      this.#shape = shape;
      this.#read = [];
      this.#reach = [];
    }
    const r = this.#results;
    let end = Number.NEGATIVE_INFINITY;
    channels.forEach((c, k) => {
      const { times, values } = c.buf;
      const n = Math.min(times.length, values.length);
      const was = this.#read[k];
      if (n) end = Math.max(end, times[n - 1]);
      const held = r.doubles(tableOf(k), c.id)!;
      const kept = was === undefined || (n >= was && stillThere(held.t, times, was) && stillThere(held.v, values, was));
      if (kept && n === was) return;
      const from = kept ? (was ?? 0) : 0;
      const columns = { t: slice(times, from, n), [c.id]: slice(values, from, n) };
      try {
        if (kept) r.appendColumns(tableOf(k), columns);
        else r.replace(tableOf(k), columns);
      } catch {
        // Times out of order: the channel shows what it had.
        return;
      }
      this.#read[k] = n;
      if (!kept) delete this.#reach[k];
    });
    if (live) r.resume();
    else if (r.running) r.finish();
    r.cut(replay && Number.isFinite(end) ? end : null);
    return r;
  }

  /** How far channel `k`'s values reach, end to end: the digits its readout at a cursor needs. `values` is its buffer
   * as last synced; only the samples that came since the last call are read, all of them again after it was written
   * anew. */
  span(k: number, values: ArrayLike<number>): number | undefined {
    const n = this.#read[k] ?? 0;
    this.#reach[k] ??= { n: 0, lo: Infinity, hi: -Infinity };
    const reach = this.#reach[k];
    for (; reach.n < n; reach.n++) {
      const v = values[reach.n];
      if (v < reach.lo) reach.lo = v;
      if (v > reach.hi) reach.hi = v;
    }
    return reach.hi > reach.lo ? reach.hi - reach.lo : undefined;
  }
}

/** Whether the first `n` samples of `now` are those held. A sample with no value stays one: NaN is itself here. */
function stillThere(held: Float64Array, now: ArrayLike<number>, n: number): boolean {
  for (let i = 0; i < n; i++) {
    const a = held[i];
    const b = now[i];
    // `held` has NaN for a missing sample, however the host wrote it (NaN, null, a hole).
    if (a !== b && (!Number.isNaN(a) || (b != null && !Number.isNaN(b)))) return false;
  }
  return true;
}

const slice = (a: ArrayLike<number>, from: number, to: number): ArrayLike<number> =>
  Array.isArray(a) || ArrayBuffer.isView(a)
    ? (a as unknown as { slice: (a: number, b: number) => ArrayLike<number> }).slice(from, to)
    : Array.from({ length: to - from }, (_, i) => a[from + i]);
