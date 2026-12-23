// ResultsPlot's traces: each plotted column of a results file on its own time base (Results format, "Several time
// bases in one plot"). A signal's table gives its `t`; a `hold` signal (and every signal of a `changes` table) keeps
// its value until the next row and is drawn as stairs; `none` is samples only. A vector or matrix signal is a trace
// per element. Numbers, integers and booleans plot; text does not. Each trace keeps its samples whole and a `MinMax`
// to thin them for the screen. A live source's traces are its growing columns, made current by `refresh`.

/** What a plot draws: a results file as read or as the service holds it, or a live source with its shape. */
export type ResultsInput = Results | LiveResults | RemoteResults;
import { isLive, type LiveResults } from "../../results/resultsLive.ts";
import type { Results, ResultsColumn, ResultsSignal } from "../../results/resultsRead.ts";
import { isRemote, type RemoteResults, type ResultsThin } from "../../results/resultsRemote.ts";
import { lowerBound, MinMax, upperBound } from "../core/thin.ts";

/** A table of a file the service holds with more rows than this is drawn from the service's thinned columns; a shorter
 * one is read whole, as a file is, so its gaps and every sample show. */
export const THIN_OVER = 200_000;
/** The buckets the whole of such a table is thinned to, and the most one request asks for. */
const OVERVIEW = 2048;
const MOST = 8192;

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

/** A thinned trace's overview of its whole table, and the part made fine since: its ends and its bucket's width. */
type Held = { overview: ResultsThin; fine?: { from: number; to: number; width: number } };

/** A file's traces, read on demand and kept: each table read once (the first time a signal on it is asked for), each
 * column's pyramid built once. What a plot holds for each file it shows. A long table of a file the service holds is
 * not read: its traces are thinned by the service, made fine over what is shown (`look`). */
export class TraceSource {
  readonly results: ResultsInput;
  readonly file: number;
  readonly #thinOver: number;
  readonly #thinned = new Map<Trace, Held>();
  /** The last `look` and `read` asked, so that a redraw doesn't ask again, and an answer overtaken is dropped. */
  #looking = "";
  #reading = "";
  readonly #tables = new Map<string, Promise<Record<string, ResultsColumn>>>();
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
    for (const id of ids) {
      const s = this.results.signal(id);
      if (!s || !plots(s)) continue;
      const r = this.results;
      const thin = !whole && isRemote(r) && (r.table(s.table)?.rows ?? 0) > this.#thinOver;
      const key = thin ? `~${id}` : id;
      let mine = this.#traces.get(key);
      if (!mine && thin) {
        const table = r.table(s.table)!;
        const overview = await r.thin(table.id, { columns: s.columns, buckets: OVERVIEW });
        mine = s.columns.map((column) => {
          const { t, v } = overview[column]!;
          const tr = { ...this.#trace(s, column, table, new MinMax(t, v)), thinned: true };
          this.#thinned.set(tr, { overview: { t, v } });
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
        let cols = this.#tables.get(table.id);
        if (!cols) this.#tables.set(table.id, (cols = this.results.readTable(table.id)));
        const c = await cols;
        const t = c.t.values as Float64Array;
        mine = s.columns.map((column) => this.#trace(s, column, table, new MinMax(t, asDoubles(c[column]))));
        this.#traces.set(key, mine);
      }
      out.push(...mine);
    }
    return out;
  }

  /** The thinned traces made fine over what is shown, [x0, x1] drawn over `pixels`: a bucket a pixel there and for a
   * view's width on each side, the overview outside it. True when any changed. */
  async look(x0: number, x1: number, pixels: number): Promise<boolean> {
    const r = this.results;
    if (!isRemote(r) || !this.#thinned.size || !(x1 > x0) || !(pixels >= 1)) return false;
    const view = x1 - x0;
    const buckets = Math.min(MOST, 3 * Math.ceil(pixels));
    const want = Math.max(view / pixels, (3 * view) / MOST);
    let changed = false;
    const tables = new Map<string, Trace[]>();
    for (const [tr, held] of this.#thinned) {
      const span = r.span(tr.table);
      if (!span) continue;
      if ((span[1] - span[0]) / OVERVIEW <= want) {
        // the overview is as fine as the screen
        if (!held.fine) continue;
        tr.minmax.update(held.overview.t, held.overview.v, held.overview.t.length, 0);
        held.fine = undefined;
        changed = true;
      } else if (!held.fine || x0 < held.fine.from || x1 > held.fine.to || held.fine.width > want) {
        tables.set(tr.table, [...(tables.get(tr.table) ?? []), tr]);
      }
    }
    if (!tables.size) {
      this.#looking = "";
      return changed;
    }
    const from = x0 - view,
      to = x1 + view;
    const asked = `${from} ${to} ${buckets} ${[...tables.values()].flat().map((t) => t.key)}`;
    if (asked === this.#looking) return changed;
    this.#looking = asked;
    const fine = await Promise.all(
      [...tables].map(async ([table, traces]) => ({
        traces,
        columns: await r.thin(table, { columns: traces.map((t) => t.column), from, to, buckets }),
      })),
    ).catch((e) => {
      this.#looking = "";
      throw e;
    });
    if (asked !== this.#looking) return changed;
    for (const { traces, columns } of fine)
      for (const tr of traces) {
        const held = this.#thinned.get(tr)!;
        const s = spliced(held.overview, columns[tr.column]!, from, to);
        tr.minmax.update(s.t, s.v, s.t.length, 0);
        held.fine = { from, to, width: (to - from) / buckets };
      }
    return true;
  }

  /** The service's own values of the thinned traces at `xs`, into each one's `exact`, for the readouts. True when
   * they were asked for and are the last asked. */
  async read(xs: readonly number[]): Promise<boolean> {
    const r = this.results;
    if (!isRemote(r) || !this.#thinned.size || !xs.length) return false;
    const traces = [...this.#thinned.keys()];
    const asked = `${xs} ${traces.map((t) => t.key)}`;
    if (asked === this.#reading) return false;
    this.#reading = asked;
    const columns = traces.map((t) => t.column);
    const at = await Promise.all(xs.map((x) => r.at(x, { columns }))).catch((e) => {
      this.#reading = "";
      throw e;
    });
    if (asked !== this.#reading) return false;
    for (const tr of traces) {
      const span = r.span(tr.table);
      tr.exact = new Map();
      for (const [i, x] of xs.entries()) {
        const v = at[i]![tr.column];
        // past a table's last row there is no value to ask for, while a held one lasts: the drawn one then stands
        if (v !== null && v !== undefined) tr.exact.set(x, Number(v));
        else if (span && x >= span[0] && x <= span[1]) tr.exact.set(x, null);
      }
    }
    return true;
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
