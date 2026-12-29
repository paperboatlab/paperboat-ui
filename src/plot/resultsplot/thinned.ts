// The traces drawn from what the pbr service thins (traces.ts: a long table's; difference.ts: two files' difference):
// an overview of the whole time base, made fine over what is shown and read out by the service's own values.
import type { ResultsCell } from "../../results/resultsRead.ts";
import type { ResultsThin } from "../../results/resultsRemote.ts";
import { lowerBound, upperBound } from "../core/thin.ts";
import type { Trace } from "./traces.ts";

/** The buckets the whole of a time base is thinned to, and the most one request asks for. */
export const OVERVIEW = 2048;
const MOST = 8192;

/** Where a thinned trace is asked for again: those of one `group` together, over their time base's `span`. */
export type Origin = {
  group: string;
  span: () => [number, number] | undefined;
  /** These traces' thinned samples of [from, to], in their order. */
  thin: (
    traces: readonly Trace[],
    q: { buckets: number; from: number; to: number },
    signal: AbortSignal,
  ) => Promise<ResultsThin[]>;
};

/** The service's value of each of these traces at `x`, in their order: null in a gap, undefined where there is none to
 * ask for. */
export type At = (x: number, traces: readonly Trace[], signal: AbortSignal) => Promise<(ResultsCell | undefined)[]>;

/** A thinned trace's overview, and the part made fine since: its ends and its bucket's width. */
type Held = { origin: Origin; overview: ResultsThin; fine?: { from: number; to: number; width: number } };

/** The fine samples of [from, to] in their place among the overview's. The service breaks a line only between two
 * samples of one answer, so where cells are missing across an end of [from, to] the overview's break there stays:
 * its NaNs before the first fine sample and after the last. */
function spliced(over: ResultsThin, fine: ResultsThin, from: number, to: number): ResultsThin {
  const a = lowerBound(over.t, from);
  const b = upperBound(over.t, to);
  const first = fine.t[0] ?? Number.POSITIVE_INFINITY;
  const last = fine.t.at(-1) ?? Number.POSITIVE_INFINITY;
  const before: number[] = [],
    after: number[] = [];
  for (let i = a; i < b; i++) {
    if (!Number.isNaN(over.v[i])) continue;
    if (over.t[i]! <= first) before.push(i);
    else if (over.t[i]! >= last) after.push(i);
  }
  const put = (o: Float64Array, f: Float64Array) => {
    const kept = (at: number[]) => at.map((i) => o[i]!);
    const parts = [o.subarray(0, a), kept(before), f, kept(after), o.subarray(b)];
    const out = new Float64Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  };
  return { t: put(over.t, fine.t), v: put(over.v, fine.v) };
}

export class Thinned {
  readonly #held = new Map<Trace, Held>();
  readonly #at: At;
  /** The last `look` and `read` asked, so that a redraw doesn't ask again, and an answer overtaken is dropped. */
  #looking = "";
  #reading = "";
  /** Each one's requests, which a newer one cancels. */
  #looks = new AbortController();
  #reads = new AbortController();

  constructor(at: At) {
    this.#at = at;
  }

  add(trace: Trace, overview: ResultsThin, origin: Origin): void {
    this.#held.set(trace, { origin, overview });
  }

  /** The traces made fine over what is shown, [x0, x1] drawn over `pixels`: a bucket a pixel there and for a view's
   * width on each side, the overview outside it. True when any changed. */
  async look(x0: number, x1: number, pixels: number): Promise<boolean> {
    if (!this.#held.size || !(x1 > x0) || !(pixels >= 1)) return false;
    const view = x1 - x0;
    const buckets = Math.min(MOST, 3 * Math.ceil(pixels));
    const want = Math.max(view / pixels, (3 * view) / MOST);
    let changed = false;
    const groups = new Map<string, { origin: Origin; traces: Trace[] }>();
    for (const [tr, held] of this.#held) {
      const span = held.origin.span();
      if (!span) continue;
      if ((span[1] - span[0]) / OVERVIEW <= want) {
        // the overview is as fine as the screen
        if (!held.fine) continue;
        tr.minmax.update(held.overview.t, held.overview.v, held.overview.t.length, 0);
        held.fine = undefined;
        changed = true;
      } else if (!held.fine || x0 < held.fine.from || x1 > held.fine.to || held.fine.width > want) {
        const group = groups.get(held.origin.group) ?? { origin: held.origin, traces: [] };
        group.traces.push(tr);
        groups.set(held.origin.group, group);
      }
    }
    if (!groups.size) {
      this.#looks.abort();
      this.#looking = "";
      return changed;
    }
    const from = x0 - view,
      to = x1 + view;
    const keys = [...groups.values()].flatMap((g) => g.traces.map((t) => t.key));
    const asked = `${from} ${to} ${buckets} ${keys}`;
    if (asked === this.#looking) return changed;
    this.#looking = asked;
    this.#looks.abort();
    const { signal } = (this.#looks = new AbortController());
    const fine = await Promise.all(
      [...groups.values()].map(async ({ origin, traces }) => ({
        traces,
        samples: await origin.thin(traces, { from, to, buckets }, signal),
      })),
    ).catch((e) => {
      if (signal.aborted) return [];
      this.#looks.abort();
      this.#looking = "";
      throw e;
    });
    if (signal.aborted || asked !== this.#looking) return changed;
    for (const { traces, samples } of fine)
      for (const [i, tr] of traces.entries()) {
        const held = this.#held.get(tr)!;
        const s = spliced(held.overview, samples[i]!, from, to);
        tr.minmax.update(s.t, s.v, s.t.length, 0);
        held.fine = { from, to, width: (to - from) / buckets };
      }
    return true;
  }

  /** The service's own values at `xs`, into each trace's `exact`, for the readouts. True when they were asked for and
   * are the last asked. */
  async read(xs: readonly number[]): Promise<boolean> {
    if (!this.#held.size || !xs.length) return false;
    const traces = [...this.#held.keys()];
    const asked = `${xs} ${traces.map((t) => t.key)}`;
    if (asked === this.#reading) return false;
    this.#reading = asked;
    this.#reads.abort();
    const { signal } = (this.#reads = new AbortController());
    const at = await Promise.all(xs.map((x) => this.#at(x, traces, signal))).catch((e) => {
      if (signal.aborted) return [];
      this.#reads.abort();
      this.#reading = "";
      throw e;
    });
    if (signal.aborted || asked !== this.#reading) return false;
    for (const [k, tr] of traces.entries()) {
      const span = this.#held.get(tr)!.origin.span();
      tr.exact = new Map();
      for (const [i, x] of xs.entries()) {
        const v = at[i]![k];
        // past a table's last row there is no value to ask for, while a held one lasts: the drawn one then stands
        if (v !== null && v !== undefined) tr.exact.set(x, Number(v));
        else if (v === null && span && x >= span[0] && x <= span[1]) tr.exact.set(x, null);
      }
    }
    return true;
  }
}
