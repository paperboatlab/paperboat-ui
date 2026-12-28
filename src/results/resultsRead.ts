// Reading a results file (paperboat docs/pbr/results.md) on the container's reader: its tables and signals from the
// manifest, each table read row by row (or whole, into typed arrays) with every cell decoded by its signal's type, and
// events.csv, parameters.csv and log.csv as rows. What a results 1.1 reader doesn't know is kept and counted.
import { type Pbr, type PbrInput, readPbr, sourceState } from "../pbr/container.ts";
import type { CsvCell } from "../pbr/csv.ts";
import { PbrError } from "../pbr/error.ts";
import type { TomlTable } from "../pbr/manifest.ts";
import { readDouble } from "../pbr/numbers.ts";
import { PRIMARY_ROLES, RESULTS_ROLES, RESULTS_VERSION, type SignalType, signalColumns } from "./resultsLayout.ts";
import {
  describeResults,
  isTable,
  type ResultsCell,
  type ResultsColumn,
  type ResultsRecord,
  type ResultsSignal,
  type ResultsTable,
  str,
  tables,
  unknownResultsKeys,
} from "./resultsShape.ts";

export { describeResults, unknownResultsKeys } from "./resultsShape.ts";
export type { ResultsCell, ResultsColumn, ResultsRecord, ResultsSignal, ResultsTable } from "./resultsShape.ts";

/** Reads a results file: the container (`readPbr`), then the results kind. A container of another kind, or of a newer
 * results major, opens as a container only: `opens` is `container` and it has no tables. */
export async function readResults(from: PbrInput, options: { fetch?: typeof fetch } = {}): Promise<Results> {
  const pbr = await readPbr(from, { kinds: { results: RESULTS_VERSION }, fetch: options.fetch });
  const r = new Results(pbr);
  if (r.opens === "kind") await r.countColumns();
  return r;
}

/** A results file, read. Its tables are read on demand: `rows` one row at a time, `readTable` whole. */
export class Results {
  readonly pbr: Pbr;
  readonly tables: ResultsTable[] = [];
  readonly signals: ResultsSignal[] = [];
  /** The saved views, as read; the first is what a viewer shows first. */
  readonly views: TomlTable[] = [];
  /** What a results 1.1 reader doesn't know, for a "not shown" line: the container's unknown keys, then `key
   * results…`, `part <path>`, `table <id>`, `signal <id>` (skipped) and `column <table>/<id>`. */
  readonly unknown: string[];

  constructor(pbr: Pbr) {
    this.pbr = pbr;
    this.unknown = [...pbr.unknown];
    if (pbr.opens !== "kind") return;
    const section = pbr.manifest.results;
    const results = isTable(section) ? section : {};
    unknownResultsKeys(results, this.unknown);
    for (const p of pbr.parts)
      if (p.listed && !(RESULTS_ROLES as readonly string[]).includes(p.role ?? "")) this.unknown.push(`part ${p.path}`);
    const d = describeResults(results, this.unknown);
    this.tables.push(...d.tables);
    for (const s of d.signals) this.signals.push(s); // 100,000 and more overflow the stack as a call's spread
    this.views.push(...d.views);
  }

  get manifest(): TomlTable {
    return this.pbr.manifest;
  }
  get opens() {
    return this.pbr.opens;
  }
  /** A run that stopped before it ended (a `writing` container): its tables end at their last whole row. */
  get stopped(): boolean {
    return this.pbr.state === "writing";
  }

  table(id: string): ResultsTable | undefined {
    return this.tables.find((t) => t.id === id);
  }
  signal(id: string): ResultsSignal | undefined {
    return this.signals.find((s) => s.id === id);
  }

  /** The stale rule for this run (container.md 2.3), given the bytes of its primary source's file now. */
  stale(now: Uint8Array | undefined): "current" | "stale" | "missing" | undefined {
    const source = this.pbr.primarySource(PRIMARY_ROLES);
    return source && sourceState(source, now);
  }

  /** A table's columns as decoded, in order: `t`, then each signal's. */
  columns(id: string): { id: string; type: SignalType; signal?: ResultsSignal }[] {
    const t = this.#table(id);
    return [
      { id: "t", type: "f64" as const },
      ...t.signals.flatMap((s) => s.columns.map((c) => ({ id: c, type: s.type, signal: s }))),
    ];
  }

  /** A table's rows, decoded, in the order of `columns`: read as they stream in, never the whole table at once. */
  async *rows(id: string): AsyncGenerator<ResultsCell[]> {
    const t = this.#table(id);
    const cols = this.columns(id);
    let at: number[] | undefined;
    let width = 0;
    let line = 1;
    for await (const row of this.pbr.rows(t.part)) {
      if (!at) {
        width = row.length;
        at = headerIndex(t, row, cols);
        continue;
      }
      line++;
      if (row.length !== width)
        throw new PbrError("csv", `${t.part}: row ${line} has ${row.length} cells, its header ${width}`);
      const out: ResultsCell[] = new Array(cols.length);
      for (let i = 0; i < cols.length; i++) out[i] = decode(row[at[i]], cols[i].type, t.part, line);
      yield out;
    }
    if (!at) throw new PbrError("csv", `${t.part} has no header`);
  }

  /** A table whole, each column in a typed array (`ResultsColumn`), by column id. */
  async readTable(id: string): Promise<Record<string, ResultsColumn>> {
    const cols = this.columns(id);
    const builders = cols.map((c) => new ColumnBuilder(c.type));
    for await (const row of this.rows(id)) for (let i = 0; i < row.length; i++) builders[i].push(row[i]);
    return Object.fromEntries(cols.map((c, i) => [c.id, builders[i].done()]));
  }

  /** events.csv's rows (`t, kind, name, value, note`), or none. */
  events(): Promise<ResultsRecord[]> {
    return this.#records("events", "events.csv");
  }
  /** parameters.csv's rows (`kind, name, value, type, unit, path, description`): `value` as its text. */
  parameters(): Promise<ResultsRecord[]> {
    return this.#records("parameters", "parameters.csv");
  }
  /** log.csv's rows (`wall, t, level, source, text`). */
  log(): Promise<ResultsRecord[]> {
    return this.#records("log", "log.csv");
  }

  #table(id: string): ResultsTable {
    const t = this.table(id);
    if (!t) throw new PbrError("missing", `no table ${id} in the results`);
    return t;
  }

  async #records(role: string, fallback: string): Promise<ResultsRecord[]> {
    const part = this.pbr.parts.find((p) => p.role === role) ?? this.pbr.part(fallback);
    if (!part) return [];
    const out: ResultsRecord[] = [];
    let head: CsvCell[] | undefined;
    let line = 1;
    for await (const row of this.pbr.rows(part.path)) {
      if (!head) {
        head = row;
        continue;
      }
      line++;
      const rec: ResultsRecord = {};
      head.forEach((h, i) => {
        if (h === null) return;
        const cell = row[i] ?? null;
        rec[h] = h === "t" ? (decode(cell, "f64", part.path, line) as number | null) : cell;
      });
      out.push(rec);
    }
    return out;
  }

  /** Counts the columns no signal names (a newer writer's), reading each table's header only. */
  async countColumns(): Promise<void> {
    for (const t of this.tables) {
      if (!this.pbr.part(t.part)) continue;
      const named = new Set(["t"]);
      for (const e of tables((this.manifest.results as TomlTable).signal))
        if (e.table === t.id)
          for (const c of signalColumns(str(e.id) ?? "", Array.isArray(e.shape) ? e.shape.map(Number) : undefined))
            named.add(c);
      for await (const head of this.pbr.rows(t.part)) {
        for (const c of head) if (c !== null && !named.has(c)) this.unknown.push(`column ${t.id}/${c}`);
        break;
      }
    }
  }
}

/** Where each decoded column is in the header; a column the manifest names but the header lacks is refused. */
function headerIndex(t: ResultsTable, head: CsvCell[], cols: { id: string }[]): number[] {
  if (head[0] !== "t") throw new PbrError("csv", `${t.part}: its first column is not t`);
  // by name: a search of the header for each of 100,000 columns takes half a minute
  const at = new Map<CsvCell, number>();
  head.forEach((h, i) => at.has(h) || at.set(h, i));
  return cols.map((c) => {
    const i = at.get(c.id);
    if (i === undefined) throw new PbrError("csv", `${t.part} has no column ${c.id}`);
    return i;
  });
}

/** A cell decoded by its type (container.md 3.3); missing stays null. */
function decode(cell: CsvCell, type: SignalType, part: string, line: number): ResultsCell {
  if (cell === null) return null;
  if (type === "text") return cell;
  if (type === "f64") {
    const x = readDouble(cell);
    if (x === undefined) throw new PbrError("number", `${part}, row ${line}: ${JSON.stringify(cell)} is not a number`);
    return x;
  }
  if (type === "i64") {
    if (!/^[+-]?[0-9]+$/.test(cell))
      throw new PbrError("number", `${part}, row ${line}: ${JSON.stringify(cell)} is not an integer`);
    return BigInt(cell);
  }
  if (cell === "1") return true;
  if (cell === "0") return false;
  throw new PbrError("number", `${part}, row ${line}: ${JSON.stringify(cell)} is not 0 or 1`);
}

/** A column grown row by row into a typed array, doubling as it fills. */
class ColumnBuilder {
  readonly type: SignalType;
  #n = 0;
  #values: Float64Array | BigInt64Array | Uint8Array | (string | null)[];
  #missing: Uint8Array | undefined;
  constructor(type: SignalType) {
    this.type = type;
    this.#values =
      type === "f64"
        ? new Float64Array(1024)
        : type === "i64"
          ? new BigInt64Array(1024)
          : type === "bool"
            ? new Uint8Array(1024)
            : [];
  }
  push(v: ResultsCell) {
    const n = this.#n++;
    if (this.type === "text") {
      (this.#values as (string | null)[]).push(v as string | null);
    } else {
      if (n === this.#values.length) {
        const bigger = new (this.#values.constructor as new (n: number) => Float64Array | BigInt64Array | Uint8Array)(
          n * 2,
        );
        bigger.set(this.#values as never);
        this.#values = bigger;
      }
      const vals = this.#values as Float64Array | BigInt64Array | Uint8Array;
      if (v === null) vals[n] = (this.type === "i64" ? 0n : this.type === "f64" ? NaN : 0) as never;
      else vals[n] = (this.type === "bool" ? (v ? 1 : 0) : v) as never;
    }
    if (v === null) {
      if (!this.#missing || this.#missing.length <= n) {
        const m = new Uint8Array(Math.max(1024, (n + 1) * 2));
        if (this.#missing) m.set(this.#missing);
        this.#missing = m;
      }
      this.#missing[n] = 1;
    }
  }
  done(): ResultsColumn {
    const n = this.#n;
    const values = this.type === "text" ? this.#values : (this.#values as Float64Array).slice(0, n);
    const col = { type: this.type, values } as ResultsColumn;
    if (this.#missing) {
      const m = new Uint8Array(n);
      m.set(this.#missing.subarray(0, n));
      col.missing = m;
    }
    return col;
  }
}
