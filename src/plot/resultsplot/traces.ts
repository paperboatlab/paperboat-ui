// ResultsPlot's traces: each plotted column of a results file on its own time base (Results format, "Several time
// bases in one plot"). A signal's table gives its `t`; a `hold` signal (and every signal of a `changes` table) keeps
// its value until the next row and is drawn as stairs; `none` is samples only. A vector or matrix signal is a trace
// per element. Numbers, integers and booleans plot; text does not. Each trace keeps its samples whole and a `MinMax`
// to thin them for the screen. A live source's traces are its growing columns, made current by `refresh`.

/** What a plot draws: a results file as read or as the service holds it, or a live source with its shape. */
export type ResultsInput = Results | LiveResults | RemoteResults;
import { isLive, type LiveResults } from "../../results/resultsLive.ts";
import type { Results, ResultsColumn, ResultsSignal } from "../../results/resultsRead.ts";
import { isRemote, type RemoteResults } from "../../results/resultsRemote.ts";
import { MinMax, upperBound } from "../core/thin.ts";
import { type Origin, OVERVIEW, Thinned } from "./thinned.ts";

/** A table of a file the service holds with more rows than this is drawn from the service's thinned columns; a shorter
 * one is read whole, as a file is, so its gaps and every sample show. */
export const THIN_OVER = 200_000;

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
  /** Its samples are the service's thinned ones, not every sample. */
  thinned?: boolean;
  /** A thinned trace's values as the service has them, at the times its readouts ask for. */
  exact?: Map<number, number | null>;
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

/** Whether a signal's id is its name as an id has to hold it, without brackets: the element `R[1,1]` of an imported
 * CSV or MAT file has the id `R(1,1)`. Such an id says nothing the name doesn't, so it isn't written beside it. */
export const respells = ({ id, name }: Pick<ResultsSignal, "id" | "name">) =>
  name !== undefined && name !== id && name.replaceAll("[", "(").replaceAll("]", ")") === id;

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

/** Where a long table's thinned traces are asked for again: together, of its file. */
const originOf = (r: RemoteResults, table: string): Origin => ({
  group: table,
  span: () => r.span(table),
  thin: async (traces, q, signal) => {
    const columns = await r.thin(table, { columns: traces.map((t) => t.column), ...q }, signal);
    return traces.map((t) => columns[t.column]!);
  },
});

/** A file's traces, read on demand and kept: each column's pyramid built once. What a plot holds for each file it
 * shows. Of a file the service holds the columns of the signals asked for are read, a table's together, and a long
 * table is not read at all: its traces are thinned by the service, made fine over what is shown (`look`). A table of
 * any other source is read whole, the first time a signal on it is asked for. */
export class TraceSource {
  readonly results: ResultsInput;
  readonly file: number;
  readonly #thinOver: number;
  readonly #thinned = new Thinned(async (x, traces, signal) => {
    const columns = traces.map((t) => t.column);
    const values = await (this.results as RemoteResults).at(x, { columns }, signal);
    return traces.map((t) => values[t.column]);
  });
  readonly #tables = new Map<string, Promise<Record<string, ResultsColumn>>>();
  /** Of a file the service holds: by column, the read that brings it. */
  readonly #columns = new Map<string, Promise<Record<string, ResultsColumn>>>();
  readonly #traces = new Map<string, Trace[]>();
  /** Each live trace's table rewrites (`replace`) as it last read them. */
  readonly #writes = new WeakMap<Trace, number>();

  constructor(results: ResultsInput, file = 0, thinOver = THIN_OVER) {
    this.results = results;
    this.file = file;
    this.#thinOver = thinOver;
  }

  /** The traces of these signals (those the file has and that plot), in the order asked. `whole` reads every sample
   * of a long table too, for what thinned ones can't give: x–y, fft and a difference. */
  async traces(ids: readonly string[], whole = false): Promise<Trace[]> {
    const out: Trace[] = [];
    const asked = isRemote(this.results) ? this.#ask(this.results, ids, whole) : undefined;
    for (const id of ids) {
      const s = this.results.signal(id);
      if (!s || !plots(s)) continue;
      const r = this.results;
      const thin = this.#long(s.table, whole);
      const key = thin ? `~${id}` : id;
      let mine = this.#traces.get(key);
      if (!mine && thin) {
        const remote = r as RemoteResults;
        const table = remote.table(s.table)!;
        const overview = await remote.thin(table.id, { columns: s.columns, buckets: OVERVIEW });
        mine = s.columns.map((column) => {
          const { t, v } = overview[column]!;
          const tr = { ...this.#trace(s, column, table, new MinMax(t, v)), thinned: true };
          this.#thinned.add(tr, { t, v }, originOf(remote, table.id));
          return tr;
        });
        this.#traces.set(key, mine);
      }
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
        this.#traces.set(key, mine);
      }
      if (!mine) {
        const table = this.results.table(s.table);
        if (!table) continue;
        const reads = s.columns.map((column) => asked?.get(column) ?? this.#whole(table.id));
        mine = (await Promise.all(reads)).map((c, i) => {
          const column = s.columns[i]!;
          const values = new MinMax(c.t.values as Float64Array, asDoubles(c[column]));
          return this.#trace(s, column, table, values);
        });
        this.#traces.set(key, mine);
      }
      out.push(...mine);
    }
    return out;
  }

  /** A table of a file the service holds that is too long to read: thinned by it, unless every sample is needed. */
  #long(table: string, whole: boolean): boolean {
    const r = this.results;
    return !whole && isRemote(r) && (r.table(table)?.rows ?? 0) > this.#thinOver;
  }

  #whole(table: string): Promise<Record<string, ResultsColumn>> {
    let read = this.#tables.get(table);
    if (!read) this.#tables.set(table, (read = this.results.readTable(table)));
    return read;
  }

  /** The reads that bring these signals' columns, of a file the service holds, by column: those held or on their way,
   * and one more a table for the rest. A read that fails is asked for again the next time. */
  #ask(r: RemoteResults, ids: readonly string[], whole: boolean) {
    const asked = new Map<string, Promise<Record<string, ResultsColumn>>>();
    const rest = new Map<string, Set<string>>();
    for (const id of ids) {
      const s = r.signal(id);
      if (!s || !plots(s) || this.#traces.has(id) || this.#long(s.table, whole)) continue;
      for (const column of s.columns) {
        const held = this.#columns.get(column);
        if (held) asked.set(column, held);
        else rest.set(s.table, (rest.get(s.table) ?? new Set()).add(column));
      }
    }
    for (const [table, columns] of rest) {
      const read = r.readTable(table, [...columns]);
      for (const column of columns) {
        this.#columns.set(column, read);
        asked.set(column, read);
      }
      read.catch(() => {
        for (const column of columns) this.#columns.delete(column);
      });
    }
    return asked;
  }

  /** The thinned traces made fine over what is shown, [x0, x1] drawn over `pixels`. True when any changed. */
  look(x0: number, x1: number, pixels: number): Promise<boolean> {
    return this.#thinned.look(x0, x1, pixels);
  }

  /** The service's own values of the thinned traces at `xs`, into each one's `exact`, for the readouts. True when
   * they were asked for and are the last asked. */
  read(xs: readonly number[]): Promise<boolean> {
    return this.#thinned.read(xs);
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
