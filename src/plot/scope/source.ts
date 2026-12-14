// The Scope's channels as a live source (stage 7: the Scope is ResultsPlot in live mode): a signal a channel, each on a
// table of its own (a channel has its own times), fed from the channels' buffers as their version ticks. A buffer that
// grew past what was read (the same first and last sample) appends its new samples; one written anew (a host's
// thinning, a new run, a replay's playhead moved back) is replaced. New channels (another id, label or unit) make a new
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

/** What was read of a channel: its samples' count, and its first and last time then. */
type Read = { n: number; first: number; last: number };

export class ScopeSource {
  #results: LiveResults | null = null;
  #shape = "";
  #read: Read[] = [];

  /** The source with the channels' samples as they are now. */
  sync(channels: readonly ScopeChannel[], live: boolean, replay: boolean, name?: string): LiveResults {
    const shape = JSON.stringify([name ?? "", ...channels.map((c) => [c.id, c.label, c.unit ?? ""])]);
    if (!this.#results || shape !== this.#shape) {
      this.#results = new LiveResults(scopeManifest(channels, name));
      this.#shape = shape;
      this.#read = [];
    }
    const r = this.#results;
    let end = Number.NEGATIVE_INFINITY;
    channels.forEach((c, k) => {
      const { times, values } = c.buf;
      const n = Math.min(times.length, values.length);
      const was = this.#read[k];
      if (n) end = Math.max(end, times[n - 1]);
      if (was && n === was.n && (!n || (times[0] === was.first && times[n - 1] === was.last))) return;
      const grew = !was || (n > was.n && (!was.n || (times[0] === was.first && times[was.n - 1] === was.last)));
      const from = was && grew ? was.n : 0;
      const columns = { t: slice(times, from, n), [c.id]: slice(values, from, n) };
      try {
        if (grew) r.appendColumns(tableOf(k), columns);
        else r.replace(tableOf(k), columns);
      } catch {
        // Times out of order: the channel shows what it had.
        return;
      }
      this.#read[k] = { n, first: n ? times[0] : 0, last: n ? times[n - 1] : 0 };
    });
    if (live) r.resume();
    else if (r.running) r.finish();
    r.cut(replay && Number.isFinite(end) ? end : null);
    return r;
  }
}

const slice = (a: ArrayLike<number>, from: number, to: number): ArrayLike<number> =>
  Array.isArray(a) || ArrayBuffer.isView(a)
    ? (a as unknown as { slice: (a: number, b: number) => ArrayLike<number> }).slice(from, to)
    : Array.from({ length: to - from }, (_, i) => a[from + i]);
