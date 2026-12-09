// ResultsPlot's traces: each plotted column of a results file on its own time base (Results format, "Several time
// bases in one plot"). A signal's table gives its `t`; a `hold` signal (and every signal of a `changes` table) keeps
// its value until the next row and is drawn as stairs; `none` is samples only. A vector or matrix signal is a trace
// per element. Numbers, integers and booleans plot; text does not. Each trace keeps its samples whole and a `MinMax`
// to thin them for the screen. A live source's traces are its growing columns, made current by `refresh`.

/** What a plot draws: a results file as read, or a live source with its shape. */
export type ResultsInput = Results | LiveResults;
import { isLive, type LiveResults } from "../../results/resultsLive.ts";
import type { Results, ResultsColumn, ResultsSignal } from "../../results/resultsRead.ts";
import { MinMax, upperBound } from "../core/thin.ts";

/** How a trace is drawn between its samples. */
export type TraceStyle = "linear" | "hold" | "none";

/** One plotted column. */
export type Trace = {
  /** Unique in the plot: the file's place and the column (`0:motor.w`, `1:pos[2]`). */
  key: string;
  /** The file's place in the plot's results: 0 the first, then each compared one. */
  file: number;
  /** The column's id in its table: the signal's id, or an element's (`pos[2]`). */
  column: string;
  signal: ResultsSignal;
  /** What the legend says: the signal's name (with the element's index), else the column. */
  label: string;
  /** The signal's unit, "" when it has none. */
  unit: string;
  style: TraceStyle;
  /** The table it comes from: its time base. */
  table: string;
  minmax: MinMax;
};

/** The types a trace can plot. */
const PLOTTED = new Set(["f64", "i64", "bool"]);

/** Whether a signal plots: a number, an integer or a boolean, not text. */
export const plots = (s: ResultsSignal) => PLOTTED.has(s.type);

/** How a signal is drawn: its interpolation, `hold` for every signal of a `changes` table and for booleans. */
export function styleOf(s: ResultsSignal, tableKind?: string): TraceStyle {
  if (s.interpolation === "hold" || s.interpolation === "none") return s.interpolation;
  return tableKind === "changes" || s.type === "bool" ? "hold" : "linear";
}

/** A column's values as doubles: integers and booleans converted, a missing cell NaN (a gap). */
export function asDoubles(col: ResultsColumn): Float64Array {
  if (col.type === "f64") return col.values;
  if (col.type === "text") return new Float64Array(col.values.length).fill(Number.NaN);
  const out = new Float64Array(col.values.length);
  for (let i = 0; i < out.length; i++) out[i] = col.missing?.[i] ? Number.NaN : Number(col.values[i]);
  return out;
}

/** What a legend calls a column: the signal's name, an element's with its index (`Position[2]`). */
export function labelOf(s: ResultsSignal, column: string): string {
  const base = s.name ?? s.id;
  return column === s.id ? base : `${base}${column.slice(s.id.length)}`;
}

/** The traces of these signals (every one that plots, when none is named), read from the file in the order asked.
 * `file` is the file's place among the plot's results. */
export function loadTraces(results: ResultsInput, file = 0, ids?: readonly string[]): Promise<Trace[]> {
  return new TraceSource(results, file).traces(ids ?? results.signals.map((s) => s.id));
}

/** A trace's value at time `x`: at a sample, that sample (at an event's two rows, the right limit, the later one);
 * between two, the line between them (`linear`) or the earlier (`hold`, `none`). Null before the first sample, after
 * the last, and in a gap; a `hold` trace keeps its last value up to `end` (the run's last time: a `changes` table
 * has no row after its last change). */
export function valueAt(trace: { minmax: MinMax; style: TraceStyle }, x: number, end?: number): number | null {
  const { t, v, n } = trace.minmax;
  const last = trace.style === "hold" && end !== undefined ? Math.max(end, t[n - 1]) : t[n - 1];
  if (!n || !(x >= t[0]) || x > last) return null;
  const i = upperBound(t, x, 0, n) - 1;
  let y = v[i];
  if (trace.style === "linear" && t[i] !== x && i + 1 < n) {
    const t0 = t[i],
      t1 = t[i + 1];
    y = t1 === t0 ? v[i + 1] : v[i] + ((v[i + 1] - v[i]) * (x - t0)) / (t1 - t0);
  }
  return Number.isNaN(y) ? null : y;
}

/** The first and last time over the traces; null when none has a sample. */
export function timeSpan(traces: readonly Trace[]): [number, number] | null {
  let a = Number.POSITIVE_INFINITY,
    b = Number.NEGATIVE_INFINITY;
  for (const tr of traces) {
    const { t, n } = tr.minmax;
    if (!n) continue;
    a = Math.min(a, t[0]);
    b = Math.max(b, t[n - 1]);
  }
  return a <= b ? [a, b] : null;
}

/** A file's traces, read on demand and kept: each table read once (the first time a signal on it is asked for), each
 * column's pyramid built once. What a plot holds for each file it shows. */
export class TraceSource {
  readonly results: ResultsInput;
  readonly file: number;
  readonly #tables = new Map<string, Promise<Record<string, ResultsColumn>>>();
  readonly #traces = new Map<string, Trace[]>();
  /** Each live trace's table rewrites (`replace`) as it last read them. */
  readonly #writes = new WeakMap<Trace, number>();

  constructor(results: ResultsInput, file = 0) {
    this.results = results;
    this.file = file;
  }

  /** The traces of these signals (those the file has and that plot), in the order asked. */
  async traces(ids: readonly string[]): Promise<Trace[]> {
    const out: Trace[] = [];
    for (const id of ids) {
      const s = this.results.signal(id);
      if (!s || !plots(s)) continue;
      let mine = this.#traces.get(id);
      const r = this.results;
      if (!mine && isLive(r)) {
        const table = r.table(s.table);
        if (!table) continue;
        mine = s.columns.flatMap((column) => {
          const col = r.doubles(table.id, column);
          if (!col) return [];
          const tr = this.#trace(s, column, table, new MinMax(col.t, col.v, col.n));
          this.#writes.set(tr, col.writes);
          return [tr];
        });
        this.#traces.set(id, mine);
      }
      if (!mine) {
        const table = this.results.table(s.table);
        if (!table) continue;
        let cols = this.#tables.get(table.id);
        if (!cols) this.#tables.set(table.id, (cols = this.results.readTable(table.id)));
        const c = await cols;
        const t = c.t.values as Float64Array;
        mine = s.columns.map((column) => this.#trace(s, column, table, new MinMax(t, asDoubles(c[column]))));
        this.#traces.set(id, mine);
      }
      out.push(...mine);
    }
    return out;
  }

  /** A live source's traces made current: each one's samples as the source has them now (grown, or cut at the
   * playhead). True when any changed. A file's traces never do. */
  refresh(): boolean {
    const r = this.results;
    if (!isLive(r)) return false;
    let changed = false;
    for (const list of this.#traces.values())
      for (const tr of list) {
        const col = r.doubles(tr.table, tr.column);
        if (!col) continue;
        const m = tr.minmax;
        const writes = this.#writes.get(tr) ?? 0;
        if (col.n === m.n && col.t === m.t && col.v === m.v && col.writes === writes) continue;
        m.update(col.t, col.v, col.n, col.writes === writes ? undefined : 0);
        this.#writes.set(tr, col.writes);
        changed = true;
      }
    return changed;
  }

  #trace(s: ResultsSignal, column: string, table: { id: string; kind: string }, minmax: MinMax): Trace {
    return {
      key: `${this.file}:${column}`,
      file: this.file,
      column,
      signal: s,
      label: labelOf(s, column),
      unit: s.unit ?? "",
      style: styleOf(s, table.kind),
      table: table.id,
      minmax,
    };
  }
}
