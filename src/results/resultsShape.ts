// What a `[results]` section describes (paperboat docs/pbr/results.md): the tables and signals with their defaults,
// and what this reader doesn't know of them. A file's reader, the service's (resultsRemote.ts) and a live source
// (resultsLive.ts) all describe a run by it, so a page has it without a file's reader.
import { PbrError } from "../pbr/error.ts";
import type { TomlTable, TomlValue } from "../pbr/manifest.ts";
import { RESULTS_LAYOUT, SIGNAL_TYPES, type SignalType, signalColumns, TABLE_KINDS } from "./resultsLayout.ts";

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

export const isTable = (v: TomlValue | undefined): v is TomlTable =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);
export const tables = (v: TomlValue | undefined): TomlTable[] => (Array.isArray(v) ? v.filter(isTable) : []);
export const str = (v: TomlValue | undefined) => (typeof v === "string" ? v : undefined);
const num = (v: TomlValue | undefined) => (typeof v === "number" ? v : typeof v === "bigint" ? Number(v) : undefined);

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
