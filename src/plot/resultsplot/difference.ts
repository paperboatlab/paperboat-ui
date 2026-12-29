// A compared file's differences from the first file's as the pbr service gives them (api.md 2.6), for tables too long
// to read here: `b` less `a` on `a`'s times, thinned, made fine and read out as a file's own thinned traces are. Two
// files read whole have theirs worked out here (model.ts, `difference`).
import type { RemoteResults } from "../../results/resultsRemote.ts";
import { MinMax } from "../core/thin.ts";
import { OVERVIEW, Thinned } from "./thinned.ts";
import type { Trace } from "./traces.ts";

export class DifferenceSource {
  /** The first file, and the one compared with it. */
  readonly base: RemoteResults;
  readonly other: RemoteResults;
  readonly #thinned: Thinned;
  readonly #traces = new Map<string, Promise<Trace>>();

  constructor(base: RemoteResults, other: RemoteResults) {
    this.base = base;
    this.other = other;
    this.#thinned = new Thinned(async (x, traces, signal) => {
      const columns = traces.map((t) => t.column);
      const [a, b] = await Promise.all([base.at(x, { columns }, signal), other.at(x, { columns }, signal)]);
      return traces.map((t) => {
        const va = a[t.column],
          vb = b[t.column];
        if (va !== null && va !== undefined && vb !== null && vb !== undefined) return Number(vb) - Number(va);
        // a gap where the one with no value has rows around x
        const past = (value: unknown, r: RemoteResults, table: string) => {
          const span = r.span(table);
          return value === null && span !== undefined && (x < span[0] || x > span[1]);
        };
        return past(va, base, t.table) || past(vb, other, t.signal.table) ? undefined : null;
      });
    });
  }

  /** The difference of `b`, the compared file's trace, from `a`, the first file's of the same column: keyed `Δ<b's
   * key>`, on `a`'s time base. */
  trace(a: Trace, b: Trace): Promise<Trace> {
    let made = this.#traces.get(b.key);
    if (!made) {
      made = this.#make(a, b);
      this.#traces.set(b.key, made);
      made.catch(() => this.#traces.delete(b.key));
    }
    return made;
  }

  async #make(a: Trace, b: Trace): Promise<Trace> {
    const { base, other } = this;
    const overview = await base.difference(other, a.column, { buckets: OVERVIEW });
    const trace: Trace = {
      ...b,
      key: `Δ${b.key}`,
      label: `Δ ${b.label}`,
      style: a.style,
      table: a.table,
      minmax: new MinMax(overview.t, overview.v),
      thinned: true,
      exact: undefined,
    };
    this.#thinned.add(trace, overview, {
      group: trace.key,
      span: () => base.span(a.table),
      thin: async (_, q) => [await base.difference(other, a.column, q)],
    });
    return trace;
  }

  look(x0: number, x1: number, pixels: number): Promise<boolean> {
    return this.#thinned.look(x0, x1, pixels);
  }

  read(xs: readonly number[]): Promise<boolean> {
    return this.#thinned.read(xs);
  }
}
