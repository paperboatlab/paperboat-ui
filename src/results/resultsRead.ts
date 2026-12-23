// Reading a results file (paperboat docs/pbr/results.md) on the container's reader: its tables and signals from the
// manifest, each table read row by row (or whole, into typed arrays) with every cell decoded by its signal's type, and
// events.csv, parameters.csv and log.csv as rows. What a results 1.1 reader doesn't know is kept and counted.
import { type Pbr, type PbrInput, readPbr, sourceState } from "../pbr/container.ts";
import type { CsvCell } from "../pbr/csv.ts";
import { PbrError } from "../pbr/error.ts";
import type { TomlTable, TomlValue } from "../pbr/manifest.ts";
import { readDouble } from "../pbr/numbers.ts";
import {
  PRIMARY_ROLES,
  RESULTS_LAYOUT,
  RESULTS_ROLES,
  RESULTS_VERSION,
  SIGNAL_TYPES,
  type SignalType,
  signalColumns,
  TABLE_KINDS,
} from "./resultsLayout.ts";

/** A signal as its `[[results.signal]]` gives it, the defaults filled in; `columns` are its column ids. */
export type ResultsSignal = {
  id: string;
  table: string;
  name?: string;
  unit?: string;
  displayUnit?: string;
  path?: string;
  description?: string;
  type: SignalType;
  interpolation: string;
  shape?: number[];
  /** A vector's or matrix's element names, row-major (results 1.1). */
  labels?: string[];
  /** The date and time the signal's `t` counts from (results 1.1). */
  startDate?: Date;
  columns: string[];
  /** Its `[[results.signal]]` as read, unknown keys too. */
  entry: TomlTable;
};

/** A table, a time base: its `[[results.table]]`, its signals of a known type in order. */
export type ResultsTable = {
  id: string;
  part: string;
  kind: string;
  /** The `t` column's unit, `s` by default. */
  unit: string;
  dt?: number;
  rows?: number;
  signals: ResultsSignal[];
  entry: TomlTable;
};

/** A cell as decoded: a double (`f64`, and `t`), an integer (`i64`), a boolean, text, or null when missing. */
export type ResultsCell = number | bigint | boolean | string | null;

/** A whole column: `f64` in a `Float64Array`, `i64` in a `BigInt64Array`, `bool` as 0 and 1 in a `Uint8Array`, `text`
 * as strings; `missing` marks its missing rows (1) when it has any. */
export type ResultsColumn =
  | { type: "f64"; values: Float64Array; missing?: Uint8Array }
  | { type: "i64"; values: BigInt64Array; missing?: Uint8Array }
  | { type: "bool"; values: Uint8Array; missing?: Uint8Array }
  | { type: "text"; values: (string | null)[]; missing?: Uint8Array };

/** A row of events.csv, parameters.csv or log.csv, by column: `t` a double, every other cell its text; null when
 * missing. */
export type ResultsRecord = Record<string, string | number | null>;

const isTable = (v: TomlValue | undefined): v is TomlTable =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);
const tables = (v: TomlValue | undefined): TomlTable[] => (Array.isArray(v) ? v.filter(isTable) : []);
const str = (v: TomlValue | undefined) => (typeof v === "string" ? v : undefined);
const num = (v: TomlValue | undefined) => (typeof v === "number" ? v : typeof v === "bigint" ? Number(v) : undefined);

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
    this.signals.push(...d.signals);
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

/** The keys of a `[results]` section a results 1.1 reader doesn't know, into `unknown`. */
export function unknownResultsKeys(results: TomlTable, unknown: string[]) {
  const layout = RESULTS_LAYOUT;
  for (const k of Object.keys(results)) if (!layout.keys?.includes(k)) unknown.push(`key results.${k}`);
  if (isTable(results.run))
    for (const k of Object.keys(results.run))
      if (!layout.sub?.run.keys?.includes(k)) unknown.push(`key results.run.${k}`);
  for (const name of ["table", "signal", "view"] as const)
    for (const [i, e] of tables(results[name]).entries())
      for (const k of Object.keys(e))
        if (!layout.sub?.[name].keys?.includes(k)) unknown.push(`key results.${name}[${i}].${k}`);
}

/** The tables, signals and views a `[results]` section describes, the defaults filled in; what a results 1.1 reader
 * doesn't know of them goes into `unknown`. A reader and a live source (resultsLive.ts) both describe a run by it. */
export function describeResults(
  results: TomlTable,
  unknown: string[] = [],
): { tables: ResultsTable[]; signals: ResultsSignal[]; views: TomlTable[] } {
  const out = { tables: [] as ResultsTable[], signals: [] as ResultsSignal[], views: [] as TomlTable[] };
  for (const e of tables(results.table)) {
    const id = str(e.id) ?? "";
    const kind = str(e.kind) ?? "";
    if (!(TABLE_KINDS as readonly string[]).includes(kind)) unknown.push(`table ${id}`);
    const t: ResultsTable = {
      id,
      part: str(e.part) ?? `tables/${id}.csv`,
      kind,
      unit: str(e.unit) ?? "s",
      signals: [],
      entry: e,
    };
    const dt = num(e.dt);
    if (dt !== undefined) t.dt = dt;
    const rows = num(e.rows);
    if (rows !== undefined) t.rows = rows;
    out.tables.push(t);
  }
  for (const e of tables(results.signal)) {
    const id = str(e.id) ?? "";
    const type = (str(e.type) ?? "f64") as SignalType;
    if (!SIGNAL_TYPES.includes(type)) {
      unknown.push(`signal ${id}`);
      continue;
    }
    const shape = Array.isArray(e.shape) ? e.shape.map((n) => Number(n)) : undefined;
    const s: ResultsSignal = {
      id,
      table: str(e.table) ?? "",
      type,
      interpolation: str(e.interpolation) ?? "linear",
      columns: signalColumns(id, shape),
      entry: e,
    };
    if (shape) s.shape = shape;
    if (shape && Array.isArray(e.labels) && e.labels.length === s.columns.length) s.labels = e.labels.map(String);
    // A manifest that came as JSON (from the service, or a host's live run) holds a time as its RFC 3339 string.
    const start = e.start_date instanceof Date || typeof e.start_date === "string" ? new Date(e.start_date) : undefined;
    if (start && !Number.isNaN(start.getTime())) s.startDate = start;
    for (const [key, k] of [
      ["name", "name"],
      ["unit", "unit"],
      ["displayUnit", "display_unit"],
      ["path", "path"],
      ["description", "description"],
    ] as const) {
      const v = str(e[k]);
      if (v !== undefined) s[key] = v;
    }
    const table = out.tables.find((t) => t.id === s.table);
    if (!table) throw new PbrError("manifest", `the signal ${id} names a table, ${s.table}, the manifest doesn't have`);
    table.signals.push(s);
    out.signals.push(s);
  }
  out.views.push(...tables(results.view));
  return out;
}

/** Where each decoded column is in the header; a column the manifest names but the header lacks is refused. */
function headerIndex(t: ResultsTable, head: CsvCell[], cols: { id: string }[]): number[] {
  if (head[0] !== "t") throw new PbrError("csv", `${t.part}: its first column is not t`);
  return cols.map((c) => {
    const i = head.indexOf(c.id);
    if (i < 0) throw new PbrError("csv", `${t.part} has no column ${c.id}`);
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
