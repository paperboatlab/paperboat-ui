// A live source with a reader's shape (Results format, "A results file as its input"; stage 7): a running
// simulation's results as it makes them, read through the same members a results file has (the manifest, its
// tables, signals and views, `table`, `signal`, `columns`, `rows`, `readTable`, `events`), so a plot draws a live
// run and a finished file alike. The run feeds it: `append` adds a table's rows, `event` an event, `finish` says it
// ended; `cut` hides what is past a replay's playhead; `replace` writes a table's rows anew (a host that thins what it
// keeps). `over` makes one of a run that is over, from its columns (a copy of its curves): a plot draws that as a file. `subscribe` is told of each change. Each column is kept as
// doubles that grow in place, and `doubles` lends them out unread, for a plot that redraws as they come.
import { PbrError } from "../pbr/error.ts";
import type { TomlTable, TomlValue } from "../pbr/manifest.ts";
import {
  describeResults,
  type ResultsCell,
  type ResultsColumn,
  type ResultsRecord,
  type ResultsSignal,
  type ResultsTable,
} from "./resultsShape.ts";
import type { SignalType } from "./resultsLayout.ts";

const isTable = (v: TomlValue | undefined): v is TomlTable =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);

/** A table's columns as they grow: `t` and each column's doubles, `n` rows filled; `missing` marks missing cells. */
type Store = {
  n: number;
  /** Counts the times its rows were written anew (`replace`): a plot then reads them all again. */
  writes: number;
  t: Float64Array;
  cols: Map<string, { type: SignalType; v: Float64Array; missing?: Uint8Array }>;
};

/** A live table's samples for a plot: times and one column's doubles (a missing cell, an integer or a boolean read
 * as a double; NaN where missing), the first `n` of them shown (fewer than filled when the playhead cuts). */
export type LiveColumn = { t: Float64Array; v: Float64Array; n: number; writes: number };

/** A run that is over, as plain columns: the times, and of each signal its id, its name and unit where it has them, and
 * a value a time, null where it has none. */
export type PlainRun = {
  title?: string;
  t: ArrayLike<number>;
  columns: readonly { id: string; name?: string; unit?: string; values: ArrayLike<number | null> }[];
};

export class LiveResults {
  readonly manifest: TomlTable;
  readonly tables: ResultsTable[];
  readonly signals: ResultsSignal[];
  readonly views: TomlTable[];
  /** What a results 1.1 reader doesn't know of the manifest (as a reader counts it). */
  readonly unknown: string[] = [];
  readonly #stores = new Map<string, Store>();
  readonly #events: ResultsRecord[] = [];
  readonly #listeners = new Set<() => void>();
  #running = true;
  #live = true;
  #cut: number | null = null;
  #version = 0;

  /** `manifest` as a results file's (its `[results]` with `table`, `signal` and `view`), as `ResultsWriter` takes it. */
  constructor(manifest: TomlTable) {
    this.manifest = manifest;
    const section = manifest.results;
    const d = describeResults(isTable(section) ? section : {}, this.unknown);
    this.tables = d.tables;
    this.signals = d.signals;
    this.views = d.views;
    for (const t of this.tables) {
      const cols = new Map<string, { type: SignalType; v: Float64Array }>();
      for (const s of t.signals) for (const c of s.columns) cols.set(c, { type: s.type, v: new Float64Array(1024) });
      this.#stores.set(t.id, { n: 0, writes: 0, t: new Float64Array(1024), cols });
      t.rows = 0;
    }
  }

  /** A run that is over, from columns already in memory: a plot draws it as it draws a file, with none of a live
   * run's controls. */
  static over({ title, t, columns }: PlainRun): LiveResults {
    const run = new LiveResults({
      ...(title !== undefined && { title }),
      results: {
        table: [{ id: "main", kind: "variable" }],
        signal: columns.map(({ id, name, unit }) => ({
          id,
          table: "main",
          ...(name !== undefined && { name }),
          ...(unit !== undefined && { unit }),
        })),
      },
    });
    run.append(
      "main",
      Array.from({ length: t.length }, (_, i) => [t[i]!, ...columns.map((c) => c.values[i] ?? null)]),
    );
    run.#live = run.#running = false;
    return run;
  }

  /** A results file's members that a live run has as well. */
  get opens(): "kind" {
    return "kind";
  }
  /** Whether this is the source of a run as it is made: false for one made of a run that is over (`over`). */
  get live(): boolean {
    return this.#live;
  }
  /** While the run goes; false once it finished. */
  get running(): boolean {
    return this.#running;
  }
  /** A run that stopped before it ended: a live one hasn't. */
  get stopped(): boolean {
    return false;
  }
  /** Counts each change (rows, an event, the cut, the end). */
  get version(): number {
    return this.#version;
  }
  /** Where a replay's playhead cuts the run (rows after it are not shown); null for none. */
  get playhead(): number | null {
    return this.#cut;
  }

  table(id: string): ResultsTable | undefined {
    return this.tables.find((t) => t.id === id);
  }
  signal(id: string): ResultsSignal | undefined {
    return this.signals.find((s) => s.id === id);
  }

  /** A table's columns in order: `t`, then each signal's. */
  columns(id: string): { id: string; type: SignalType; signal?: ResultsSignal }[] {
    const t = this.#table(id);
    return [
      { id: "t", type: "f64" as const },
      ...t.signals.flatMap((s) => s.columns.map((c) => ({ id: c, type: s.type, signal: s }))),
    ];
  }

  /** Rows for a table, each `[t, ...]` in the order of `columns` (as `ResultsWriter`'s `row`): a number for `f64`, a
   * number or bigint for `i64`, a boolean (or 0 and 1) for `bool`, null when missing. Times go up, or stay (an
   * event's two rows). Text columns aren't kept: a live plot doesn't draw them. */
  append(id: string, rows: readonly (readonly ResultsCell[])[]) {
    if (!rows.length) return;
    const table = this.#table(id);
    const store = this.#store(id);
    const cols = this.columns(id);
    this.#reserve(store, store.n + rows.length);
    let last = store.n ? store.t[store.n - 1] : Number.NEGATIVE_INFINITY;
    for (const row of rows) {
      if (row.length !== cols.length)
        throw new PbrError("csv", `a row of ${id} has ${row.length} cells, its table ${cols.length}`);
      const t = Number(row[0]);
      if (!(t >= last)) throw new PbrError("number", `${id}: the time ${t} comes before ${last}`);
      last = t;
      const i = store.n++;
      store.t[i] = t;
      for (let k = 1; k < cols.length; k++) {
        const col = store.cols.get(cols[k].id)!;
        const cell = row[k];
        if (cell === null || cell === undefined || typeof cell === "string") {
          col.v[i] = Number.NaN;
          if (!col.missing || col.missing.length < col.v.length) {
            const m = new Uint8Array(col.v.length);
            if (col.missing) m.set(col.missing);
            col.missing = m;
          }
          col.missing[i] = 1;
        } else col.v[i] = typeof cell === "boolean" ? (cell ? 1 : 0) : Number(cell);
      }
    }
    table.rows = store.n;
    this.#changed();
  }

  /** Many rows at once, by column: `t` and each column's values, all the same length (a solver's block of steps). */
  appendColumns(id: string, columns: Record<string, ArrayLike<number>>) {
    const cols = this.columns(id);
    const n = columns.t?.length ?? 0;
    const rows: number[][] = [];
    for (let i = 0; i < n; i++) rows.push(cols.map((c) => columns[c.id]?.[i] ?? Number.NaN));
    this.append(id, rows);
  }

  /** A table's rows written anew, by column (as `appendColumns`): what was there goes. */
  replace(id: string, columns: Record<string, ArrayLike<number>>) {
    const store = this.#store(id);
    store.n = 0;
    store.writes++;
    for (const col of store.cols.values()) col.missing = undefined;
    this.#table(id).rows = 0;
    if (columns.t?.length) this.appendColumns(id, columns);
    else this.#changed();
  }

  /** An event (`t, kind, name, value, note`), drawn as a marker. */
  event(e: ResultsRecord) {
    this.#events.push(e);
    this.#changed();
  }

  /** The run ended: a plot shows it whole, as a finished result. */
  finish() {
    this.#running = false;
    this.#changed();
  }

  /** The run goes again after `finish` (a host that keeps one source for its next run). */
  resume() {
    if (this.#running) return;
    this.#running = true;
    this.#changed();
  }

  /** A replay's playhead: only rows at or before `t` are shown; null shows them all. */
  cut(t: number | null) {
    if (t === this.#cut) return;
    this.#cut = t;
    this.#changed();
  }

  /** Told of each change; returns the way to stop. */
  subscribe(fn: () => void): () => void {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  /** A column's samples as they are, for a plot: its table's times and its doubles, unread and uncopied (they stay
   * the same arrays until the table grows past their room), with `n` the rows shown (the playhead's cut). */
  doubles(table: string, column: string): LiveColumn | undefined {
    const store = this.#stores.get(table);
    const col = store?.cols.get(column);
    if (!store || !col) return undefined;
    return { t: store.t, v: col.v, n: this.#shown(store), writes: store.writes };
  }

  /** A table's rows as shown, in the order of `columns`. */
  async *rows(id: string): AsyncGenerator<ResultsCell[]> {
    const store = this.#store(id);
    const cols = this.columns(id);
    const n = this.#shown(store);
    for (let i = 0; i < n; i++)
      yield cols.map((c, k) => {
        if (!k) return store.t[i];
        const col = store.cols.get(c.id)!;
        if (col.missing?.[i]) return null;
        const x = col.v[i];
        return c.type === "i64" ? BigInt(x) : c.type === "bool" ? x !== 0 : x;
      });
  }

  /** A table as shown, each column typed as a reader gives it (copied: the live arrays keep growing). */
  async readTable(id: string): Promise<Record<string, ResultsColumn>> {
    const store = this.#store(id);
    const n = this.#shown(store);
    const out: Record<string, ResultsColumn> = { t: { type: "f64", values: store.t.slice(0, n) } };
    for (const [c, col] of store.cols) {
      const missing = col.missing ? col.missing.slice(0, n) : undefined;
      const v = col.v.subarray(0, n);
      const typed: ResultsColumn =
        col.type === "i64"
          ? { type: "i64", values: BigInt64Array.from(v, (x) => (Number.isFinite(x) ? BigInt(x) : 0n)) }
          : col.type === "bool"
            ? { type: "bool", values: Uint8Array.from(v, (x) => (x ? 1 : 0)) }
            : { type: "f64", values: v.slice() };
      if (missing?.some((m) => m)) typed.missing = missing;
      out[c] = typed;
    }
    return out;
  }

  /** The events so far (at or before the playhead). */
  events(): Promise<ResultsRecord[]> {
    const cut = this.#cut;
    return Promise.resolve(
      cut === null ? [...this.#events] : this.#events.filter((e) => typeof e.t !== "number" || e.t <= cut),
    );
  }

  /** Rows shown of a table: all, or those at or before the playhead. */
  #shown(store: Store): number {
    if (this.#cut === null) return store.n;
    let lo = 0,
      hi = store.n;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (store.t[mid] <= this.#cut) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Room for `n` rows in each of a table's arrays, doubling. */
  #reserve(store: Store, n: number) {
    if (n <= store.t.length) return;
    const room = Math.max(n, store.t.length * 2);
    const grow = (a: Float64Array) => {
      const b = new Float64Array(room);
      b.set(a.subarray(0, store.n));
      return b;
    };
    store.t = grow(store.t);
    for (const col of store.cols.values()) {
      col.v = grow(col.v);
      if (col.missing) {
        const m = new Uint8Array(room);
        m.set(col.missing.subarray(0, store.n));
        col.missing = m;
      }
    }
  }

  #changed() {
    this.#version++;
    for (const fn of this.#listeners) fn();
  }

  #table(id: string): ResultsTable {
    const t = this.table(id);
    if (!t) throw new PbrError("missing", `no table ${id} in the results`);
    return t;
  }
  #store(id: string): Store {
    this.#table(id);
    return this.#stores.get(id)!;
  }
}

/** Whether a plot's input is a live source (it grows) rather than a file read whole. */
export const isLive = (r: unknown): r is LiveResults => r instanceof LiveResults;
