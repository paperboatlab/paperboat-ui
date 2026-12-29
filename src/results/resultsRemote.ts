// A results file through the pbr service (paperboat docs/pbr/api.md), for a page that reads and writes none itself.
// `openResults` has a reader's shape (`Results`: the manifest, tables, signals, views, `rows`, `readTable`, the
// events, parameters and log), so what takes a file takes it too, and adds what the service works out: `thin`, `at`,
// `edits` and `subscribe`. `createResults` has `ResultsWriter`'s shape, for a run written as it goes.
import type { Change, EditMark, FileHead, FileState, PbrValue, Start } from "../pbr/answers.ts";
import {
  pbrClient,
  PbrServiceError,
  type PbrClient,
  type PbrEvent,
  type PbrFile,
  type PbrWriting,
} from "../pbr/client.ts";
import { parseVersion } from "../pbr/version.ts";
import { type CsvCell, csvLine, parseCsv } from "../pbr/csv.ts";
import { PbrError } from "../pbr/error.ts";
import type { FrameColumn, Frame as PbrFrame } from "../pbr/frames.ts";
import { type TomlTable, type TomlValue, tomlDate } from "../pbr/manifest.ts";
import { formatDouble, readDouble } from "../pbr/numbers.ts";
import { RESULTS_VERSION, type SignalType, signalColumns, spell } from "./resultsLayout.ts";
import {
  describeResults,
  type ResultsCell,
  type ResultsColumn,
  type ResultsRecord,
  type ResultsSignal,
  type ResultsTable,
  unknownResultsKeys,
} from "./resultsShape.ts";
import type {
  ResultsEvent,
  ResultsLogLine,
  ResultsParameter,
  ResultsTableWriter,
  ResultsValue,
} from "./resultsWrite.ts";

/** A thinned column's samples, in time order. */
export type ResultsThin = { t: Float64Array; v: Float64Array };

/** Rows and records are sent a batch at a time; `flush` sends what waits. */
const BATCH = 4096;

const isTable = (v: TomlValue | undefined): v is TomlTable =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);
const tablesOf = (v: TomlValue | undefined): TomlTable[] => (Array.isArray(v) ? v.filter(isTable) : []);

/** A double of an answer: a number, or `"NaN"`, `"Inf"`, `"-Inf"`. */
const double = (v: PbrValue): number =>
  typeof v === "number" ? v : typeof v === "string" ? (readDouble(v) ?? NaN) : NaN;

/** An answer's cell by its signal's type, as a reader decodes it. */
function typed(v: PbrValue, type: SignalType | undefined): ResultsCell {
  if (v === null) return null;
  if (type === "i64") return BigInt(v);
  if (type === "bool") return v === true || v === 1 || v === "1";
  if (type === "text") return String(v);
  return double(v);
}

/** What a manifest says of a results file, as a reader lists it. */
function described(manifest: TomlTable) {
  const version = parseVersion(manifest.kind_version);
  const opens: "kind" | "container" =
    manifest.kind === "results" && version?.[0] === parseVersion(RESULTS_VERSION)![0] ? "kind" : "container";
  const unknown: string[] = [];
  const section = isTable(manifest.results) ? manifest.results : {};
  if (opens === "kind") unknownResultsKeys(section, unknown);
  const d = opens === "kind" ? describeResults(section, unknown) : { tables: [], signals: [], views: [] };
  return { ...d, manifest, opens, unknown };
}

/** Makes `list` hold `items`, in place: 100,000 and more overflow the stack as a call's spread. */
function refill<T>(list: T[], items: readonly T[]) {
  list.length = 0;
  for (const x of items) list.push(x);
}

/** Opens a results file through the service: its manifest, state and tables are read, its rows only when asked for. */
export async function openResults(path: string, options: { client?: PbrClient } = {}): Promise<RemoteResults> {
  const results = new RemoteResults(path, options.client ?? pbrClient());
  await results.refresh();
  return results;
}

/** A results file as the service gives it. `refresh` reads it again; `subscribe` does that as it changes. */
export class RemoteResults {
  readonly path: string;
  readonly tables: ResultsTable[] = [];
  readonly signals: ResultsSignal[] = [];
  /** The saved views; the first is what a viewer shows first. */
  readonly views: TomlTable[] = [];
  /** The `results` keys, tables and signals a results 1.1 reader doesn't know. */
  readonly unknown: string[] = [];
  readonly #client: PbrClient;
  readonly #file: PbrFile;
  #manifest: TomlTable = {};
  #etag = "";
  #opens: "kind" | "container" = "container";
  #state?: FileState;
  #serves?: readonly string[];
  readonly #spans = new Map<string, [number, number]>();

  constructor(path: string, client: PbrClient) {
    this.path = path;
    this.#client = client;
    this.#file = client.open(path);
  }

  get manifest(): TomlTable {
    return this.#manifest;
  }
  /** The service and root it is read from: two files of one have their difference from it. */
  get where(): string {
    return this.#client.where;
  }
  /** The manifest's hash, which an edit takes. */
  get etag(): string {
    return this.#etag;
  }
  get opens() {
    return this.#opens;
  }
  /** A run that stopped before it ended: its tables end at their last whole row. */
  get stopped(): boolean {
    return this.#state?.state === "stopped";
  }
  /** A run being written now. */
  get running(): boolean {
    return this.#state?.state === "writing";
  }
  /** Whether a data edit is in force. */
  get edited(): boolean {
    return this.#state?.edited === true;
  }

  /** The stale rule for this run (container.md 2.3), as the service finds its primary source. */
  stale(): "current" | "stale" | "missing" | undefined {
    const stale = this.#state?.stale;
    return stale === "none" ? undefined : stale;
  }

  /** Whether its service has `feature` (`difference`, `export`, `import`): an earlier one has none of them, and is
   * to be asked for none. */
  serves(feature: "difference" | "export" | "import"): boolean {
    return this.#serves?.includes(feature) === true;
  }

  async refresh(): Promise<void> {
    const [{ manifest, etag }, state, serves] = await Promise.all([
      // the one already read is not read again: with 100,000 signals that takes long, and a run is asked after often
      this.#file.manifest(this.#etag || undefined),
      this.#file.state(),
      // asked once; a service that doesn't say is taken to have none, and is asked again next time
      this.#serves ??
        this.#client.hello().then(
          (h) => h.features ?? [],
          () => undefined,
        ),
    ]);
    this.#serves = serves;
    const next = manifest && described(manifest as unknown as TomlTable);
    const opens = next ? next.opens : this.#opens;
    const sizes = opens === "kind" ? (await this.#file.signals()).tables : [];
    this.#spans.clear();
    for (const s of sizes) {
      const table = (next ? next.tables : this.tables).find((t) => t.id === s.id);
      if (table) table.rows = s.rows;
      if (s.first !== null && s.last !== null) this.#spans.set(s.id, [double(s.first), double(s.last)]);
    }
    this.#etag = etag;
    this.#state = state;
    if (!next) return;
    this.#manifest = next.manifest;
    this.#opens = next.opens;
    refill(this.tables, next.tables);
    refill(this.signals, next.signals);
    refill(this.views, next.views);
    refill(this.unknown, next.unknown);
  }

  table(id: string): ResultsTable | undefined {
    return this.tables.find((t) => t.id === id);
  }
  signal(id: string): ResultsSignal | undefined {
    return this.signals.find((s) => s.id === id);
  }
  /** A table's first and last `t`; undefined for one with no rows. */
  span(id: string): [number, number] | undefined {
    return this.#spans.get(id);
  }

  /** A table's columns in order: `t`, then each signal's. */
  columns(id: string): { id: string; type: SignalType; signal?: ResultsSignal }[] {
    const t = this.#table(id);
    return [
      { id: "t", type: "f64" as const },
      ...t.signals.flatMap((s) => s.columns.map((c) => ({ id: c, type: s.type, signal: s }))),
    ];
  }

  /** A table's rows, in the order of `columns`, as they come from the service; `range` those from a row to another,
   * both counted from 0. */
  async *rows(id: string, range?: readonly [number, number]): AsyncGenerator<ResultsCell[]> {
    for await (const block of this.#blocks(id, range))
      for (let i = 0; i < block.rows; i++)
        yield block.columns.map((c) => {
          if (c.missing?.[i]) return null;
          return c.type === "bool" ? c.values[i] === 1 : (c.values[i] as ResultsCell);
        });
  }

  /** A table's rows whole, each column in a typed array, by column id: `columns` and `t`, or every column. The service
   * is asked for those only, so what a table of many columns costs is what is taken of it. */
  async readTable(id: string, columns?: readonly string[]): Promise<Record<string, ResultsColumn>> {
    const asked = columns && new Set(columns);
    const cols = this.columns(id).filter((c, i) => !asked || !i || asked.has(c.id));
    const blocks: ResultsColumn[][] = [];
    for await (const block of this.#blocks(id, undefined, cols)) blocks.push(block.columns);
    return Object.fromEntries(
      cols.map((c, k) => [
        c.id,
        join(
          c.type,
          blocks.map((b) => b[k]),
        ),
      ]),
    );
  }

  /** Each column of a table thinned for the screen (api.md 2.2): a range cut into `buckets`, and of each bucket its
   * first, lowest, highest and last sample. Every column that isn't text, unless `columns` names some. */
  async thin(
    id: string,
    options: { buckets: number; columns?: readonly string[]; from?: number; to?: number },
    signal?: AbortSignal,
  ): Promise<Record<string, ResultsThin>> {
    const columns =
      options.columns ??
      this.columns(id)
        .slice(1)
        .filter((c) => c.type !== "text")
        .map((c) => c.id);
    if (!columns.length) return {};
    const parts = new Map<string, ResultsThin[]>(columns.map((c) => [c, []]));
    const { buckets, from, to } = options;
    const end = this.span(id)?.[1];
    for await (const frame of this.#file.thin({ table: id, columns, from, to, buckets, end }, signal)) {
      const [column, samples] = thinnedOf(frame);
      parts.get(column)?.push(samples);
    }
    return Object.fromEntries([...parts].map(([c, p]) => [c, joinThin(p)]));
  }

  /** `other`'s column less this file's, on this file's times, thinned as `thin` (api.md 2.6): for two files of one
   * service and root (`where`). */
  async difference(
    other: RemoteResults,
    column: string,
    options: { buckets: number; from?: number; to?: number },
  ): Promise<ResultsThin> {
    const parts: ResultsThin[] = [];
    for await (const frame of this.#client.difference(this.path, other.path, column, options))
      parts.push(thinnedOf(frame)[1]);
    return joinThin(parts);
  }

  /** Each column's value at `t`, by its signal's interpolation; null outside its table's times. */
  async at(
    t: number,
    options: { columns?: readonly string[]; side?: "left" | "right" } = {},
    signal?: AbortSignal,
  ): Promise<Record<string, ResultsCell>> {
    const { values } = await this.#file.at(t, options, signal);
    const types = new Map(this.signals.flatMap((s) => s.columns.map((c) => [c, s.type] as const)));
    return Object.fromEntries(Object.entries(values).map(([id, v]) => [id, typed(v, types.get(id))]));
  }

  /** An export of this file from the service: every sample, in the file's own units. */
  async export(as: "csv" | "mat" | "pbr", q: { signals?: readonly string[]; from?: number; to?: number } = {}) {
    return (await this.#client.export(this.path, { as, ...q })).blob;
  }

  /** `importResults` beside this file. */
  import(as: "csv" | "mat", file: Blob, stem: string, title: string) {
    const dir = this.path.slice(0, Math.max(0, this.path.lastIndexOf("/")));
    return importResults(this.#client, as, file, stem, title, dir);
  }

  /** The file's marks, newest first: what each did and what may be done with it. */
  edits(): Promise<EditMark[]> {
    return this.#file.edits();
  }

  /** Puts back what mark `edit` replaced, itself a mark, and reads the file again. A file changed since it was read
   * is refused (412) and read again, so that what may be done with it can be asked anew. */
  async undo(edit: number, change: Change): Promise<void> {
    try {
      await this.#client.undo(this.path, change, { edit, etag: this.#etag });
    } finally {
      await this.refresh();
    }
  }

  /** The run's events, from the record `from` on: one who follows the file asks only for those it hasn't. */
  events(from = 0): Promise<ResultsRecord[]> {
    return this.#records("events.csv", from);
  }
  parameters(): Promise<ResultsRecord[]> {
    return this.#records("parameters.csv");
  }
  log(): Promise<ResultsRecord[]> {
    return this.#records("log.csv");
  }

  /** Told of each change of the file, once this has read it: rows appended, the run finished or stopped, an edit, its
   * source changed. Returns the way to stop. */
  subscribe(fn: (event: PbrEvent) => void, onError?: (e: unknown) => void): () => void {
    let queue = Promise.resolve();
    let stopped = false;
    const close = this.#client.events(
      { path: this.path },
      (event) => {
        queue = queue
          .then(async () => {
            if (stopped) return;
            if (event.event === "grew") this.#grew(event);
            else if (event.event !== "removed" && event.event !== "renamed") await this.refresh();
            if (!stopped) fn(event);
          })
          .catch((e) => onError?.(e));
      },
      onError,
    );
    return () => {
      stopped = true;
      close();
    };
  }

  /** `pbr.grew`'s `tables`: each one's rows so far and its last `t`. */
  #grew(event: PbrEvent) {
    for (const g of (event.tables ?? []) as { id: string; rows: number; t: PbrValue }[]) {
      const table = this.table(g.id);
      if (!table) continue;
      table.rows = g.rows;
      if (g.t === null) continue;
      const last = double(g.t);
      this.#spans.set(g.id, [this.#spans.get(g.id)?.[0] ?? last, last]);
    }
  }

  #table(id: string): ResultsTable {
    const t = this.table(id);
    if (!t) throw new PbrError("missing", `no table ${id} in the results`);
    return t;
  }

  /** A table's columns a frame at a time: numbers and booleans from the service's frames, text from its CSV. */
  async *#blocks(
    id: string,
    range?: readonly [number, number],
    cols = this.columns(id), // `t` first
  ): AsyncGenerator<{ rows: number; columns: ResultsColumn[] }> {
    const text = cols.filter((c) => c.type === "text").map((c) => c.id);
    let head: CsvCell[] = [];
    let cells: CsvCell[][] | undefined;
    if (text.length) {
      const rows = range?.join("-");
      [head = [], ...cells] = parseCsv(await this.#file.csv({ table: id, columns: ["t", ...text], rows }));
      if (!cells.length) return;
    }
    const columns = ["t", ...cols.slice(1).flatMap((c) => (c.type === "text" ? [] : [c.id]))];
    let first = 0;
    // the CSV's rows and no more, so that a run still writing gives every column the same rows
    const from = range?.[0] ?? 0;
    const rows = cells ? `${from}-${from + cells.length - 1}` : range?.join("-");
    for await (const frame of this.#file.rows({ table: id, columns, rows })) {
      const block = cols.map((c): ResultsColumn => {
        if (c.type === "text") {
          const k = head.indexOf(c.id);
          const values = cells!.slice(first, first + frame.rows).map((r) => r[k] ?? null);
          const missing = Uint8Array.from(values, (v) => (v === null ? 1 : 0));
          return missing.includes(1) ? { type: "text", values, missing } : { type: "text", values };
        }
        const f = frame.columns.find((x) => x.id === c.id);
        if (!f) throw new PbrError("io", `the pbr service sent no column ${c.id} of ${id}`);
        // a missing row's slot holds zero in a frame, and NaN in a reader's column of doubles
        if (f.type === "f64") f.missing?.forEach((m, i) => m && (f.values[i] = NaN));
        return f;
      });
      first += frame.rows;
      yield { rows: frame.rows, columns: block };
    }
  }

  async #records(part: "events.csv" | "parameters.csv" | "log.csv", from = 0): Promise<ResultsRecord[]> {
    const out: ResultsRecord[] = [];
    let offset: number | null = from;
    while (offset !== null) {
      const page: { rows: Record<string, PbrValue>[]; next: number | null } = await this.#file
        .records(part, { offset, limit: 10_000 })
        .catch((e) => {
          // a file without the part has no such records
          if (e instanceof PbrServiceError && e.reason === "missing") return { rows: [], next: null };
          throw e;
        });
      for (const row of page.rows)
        out.push((row.t === null || row.t === undefined ? row : { ...row, t: double(row.t) }) as ResultsRecord);
      offset = page.next;
    }
    return out;
  }
}

/** Whether a plot's input is a file the service holds. */
export const isRemote = (r: unknown): r is RemoteResults => r instanceof RemoteResults;

/** A thinned frame's column and samples, NaN where it has no value: a line breaks there. */
function thinnedOf(frame: PbrFrame): [string, ResultsThin] {
  const t = frame.columns.find((c) => c.id === "t");
  const v = frame.columns.find((c) => c.id === frame.for);
  if (t?.type !== "f64" || !v) throw new PbrError("io", "the pbr service sent a thinned frame with no column");
  const values = v.type === "f64" ? v.values : Float64Array.from(v.values as ArrayLike<number | bigint>, Number);
  v.missing?.forEach((m, i) => m && (values[i] = NaN));
  return [v.id, { t: t.values, v: values }];
}

/** A column's thinned frames, end to end. */
function joinThin(parts: readonly ResultsThin[]): ResultsThin {
  const one = (of: (p: ResultsThin) => Float64Array) =>
    join(
      "f64",
      parts.map((p) => ({ type: "f64" as const, values: of(p) })),
    ).values as Float64Array;
  return { t: one((p) => p.t), v: one((p) => p.v) };
}

/** Blocks of one column, end to end. */
function join(type: SignalType, parts: readonly ResultsColumn[]): ResultsColumn {
  const n = parts.reduce((sum, p) => sum + p.values.length, 0);
  const values =
    type === "text"
      ? parts.flatMap((p) => p.values as (string | null)[])
      : type === "f64"
        ? new Float64Array(n)
        : type === "i64"
          ? new BigInt64Array(n)
          : new Uint8Array(n);
  const missing = parts.some((p) => p.missing) ? new Uint8Array(n) : undefined;
  let at = 0;
  for (const p of parts) {
    if (!Array.isArray(values)) values.set(p.values as never, at);
    if (p.missing) missing!.set(p.missing, at);
    at += p.values.length;
  }
  return { type, values, ...(missing && { missing }) } as ResultsColumn;
}

/** A CSV or MAT file of the reader's computer, made a `.pbr` by the service in `dir` (its folder for runs when none is
 * given) and opened. The service names it (`<stem> <date time>.pbr`, the naming rule), so no file is written over. */
export async function importResults(
  client: PbrClient,
  as: "csv" | "mat",
  file: Blob,
  stem: string,
  title: string,
  dir?: string,
) {
  const { path } = await client.import({ as, file, name: stem, dir, title });
  return { results: await openResults(path, { client }), path };
}

// ── writing ──

/** A manifest as JSON takes it: the kit's integers as numbers (a `Date` turns into its string by itself). */
function plain<T>(v: T): T {
  return JSON.parse(
    JSON.stringify(v, (_, x) => {
      if (typeof x !== "bigint") return x;
      if (!Number.isSafeInteger(Number(x))) throw new PbrError("number", `${x} is too large to send`);
      return Number(x);
    }),
  );
}

/** A cell as a frame holds it, checked against its column's type; null is missing. */
function held(v: ResultsValue, type: SignalType): number | bigint | string | null {
  if (v === null || v === undefined) return null;
  if (type === "text") return String(v);
  if (type === "f64" && typeof v === "number") return v;
  if (type === "bool" && typeof v === "boolean") return v ? 1 : 0;
  if (type === "i64" && (typeof v === "bigint" || Number.isSafeInteger(v))) {
    const x = BigInt(v as number | bigint);
    if (BigInt.asIntN(64, x) === x) return x;
  }
  throw new PbrError("number", `${String(v)} is not ${type}`);
}

function frameColumn(id: string, type: SignalType, values: (number | bigint | string | null)[]): FrameColumn {
  const missing = Uint8Array.from(values, (v) => (v === null ? 1 : 0));
  const some = missing.includes(1) ? { missing } : {};
  if (type === "i64") return { id, type, values: BigInt64Array.from(values, (v) => (v ?? 0n) as bigint), ...some };
  if (type === "bool") return { id, type, values: Uint8Array.from(values, (v) => (v ?? 0) as number), ...some };
  return { id, type: "f64", values: Float64Array.from(values, (v) => (v ?? 0) as number), ...some };
}

/** A time of an event or a log line as JSON holds it. */
const time = (t: number | null | undefined) =>
  t === null || t === undefined ? null : Number.isFinite(t) ? t : formatDouble(t);

type RecordKind = "events" | "parameters" | "log";
type Pending = { ids: string[]; types: SignalType[]; rows: (number | bigint | string | null)[][] };

/** Starts a results file through the service. `manifest` is as `ResultsWriter`'s: its `[[results.table]]` and
 * `[[results.signal]]` are declared to the service as each table is started. */
export async function createResults(
  start: Omit<Start, "kind" | "manifest"> & { manifest: TomlTable },
  options: { client?: PbrClient } = {},
): Promise<RemoteResultsWriter> {
  const { manifest, ...where } = start;
  const { table: _, signal: __, ...results } = isTable(manifest.results) ? manifest.results : {};
  const writing = await (options.client ?? pbrClient()).write({
    ...where,
    kind: "results",
    manifest: plain({ ...manifest, results }) as unknown as Start["manifest"],
  });
  return new RemoteResultsWriter(writing, manifest);
}

/** A run being written by the service. Its requests go one at a time, in the order asked; once rows or records are
 * refused nothing more is sent, and each later call says why. */
export class RemoteResultsWriter {
  readonly path: string;
  readonly #writing: PbrWriting;
  readonly #manifest: TomlTable;
  readonly #tables = new Map<string, Pending>();
  readonly #records: Record<RecordKind, Record<string, unknown>[]> = { events: [], parameters: [], log: [] };
  #queue: Promise<unknown> = Promise.resolve();
  #failed?: unknown;

  constructor(writing: PbrWriting, manifest: TomlTable) {
    this.path = writing.path;
    this.#writing = writing;
    this.#manifest = manifest;
  }

  /** The service copies a file of the folder that made the run (container.md 4.1); a page uploads none. */
  source(from: string, role?: string): Promise<void> {
    return this.#send(() => this.#writing.source(from, role), false).then(() => {});
  }

  /** Starts a table of the manifest's `[[results.table]]`: its columns in the order to write, `t` first, then every
   * column of its signals. */
  async table(id: string, columns: readonly string[]): Promise<ResultsTableWriter> {
    const results = isTable(this.#manifest.results) ? this.#manifest.results : {};
    const entry = tablesOf(results.table).find((t) => t.id === id);
    if (!entry) throw new PbrError("manifest", `no table ${id} in the manifest's [[results.table]]`);
    if (this.#tables.has(id)) throw new PbrError("manifest", `the table ${id} is written twice`);
    if (columns[0] !== "t") throw new PbrError("manifest", `the table ${id}'s first column is not t`);
    const signals = tablesOf(results.signal).filter((s) => s.table === id);
    const types = new Map<string, SignalType>([["t", "f64"]]);
    for (const s of signals) {
      const shape = Array.isArray(s.shape) ? s.shape.map(Number) : undefined;
      for (const c of signalColumns(String(s.id), shape))
        types.set(c, (typeof s.type === "string" ? s.type : "f64") as SignalType);
    }
    for (const c of columns)
      if (!types.has(c)) throw new PbrError("manifest", `the table ${id} has no signal with the column ${c}`);
    for (const c of types.keys())
      if (!columns.includes(c)) throw new PbrError("manifest", `the table ${id} is missing the column ${c}`);
    const { part: _, rows: __, ...given } = entry;
    const declared = await this.#send(() => this.#writing.table(plain(given), signals.map(plain)), false);
    // the service's own order of the columns, which a frame and a CSV row follow
    const order = declared.columns.map((c) => columns.indexOf(c));
    const pending: Pending = { ids: declared.columns, types: declared.columns.map((c) => types.get(c)!), rows: [] };
    this.#tables.set(id, pending);
    const own = columns.map((c) => types.get(c)!);
    let count = 0;
    return {
      row: async (cells) => {
        if (cells.length !== columns.length)
          throw new PbrError("csv", `a row of ${cells.length} cells for the table ${id} of ${columns.length} columns`);
        const row = cells.map((v, i) => held(v, own[i]));
        pending.rows.push(order.map((i) => row[i]));
        count++;
        if (pending.rows.length >= BATCH) await this.#sendRows(id, pending);
      },
      get rows() {
        return count;
      },
    };
  }

  async event(e: ResultsEvent): Promise<void> {
    return this.#record("events", {
      t: time(e.t),
      kind: e.kind,
      name: e.name,
      value: e.value ?? null,
      note: e.note ?? null,
      ...(e.signal == null ? {} : { signal: e.signal }),
    });
  }

  async parameter(p: ResultsParameter): Promise<void> {
    const value = typeof p.value === "string" ? p.value : spell(p.value, p.type);
    const { kind, name, type } = p;
    return this.#record("parameters", {
      kind,
      name,
      value,
      type,
      unit: p.unit ?? null,
      path: p.path ?? null,
      description: p.description ?? null,
    });
  }

  async log(l: ResultsLogLine): Promise<void> {
    const wall = typeof l.wall === "string" ? l.wall : tomlDate(l.wall);
    return this.#record("log", { wall, t: time(l.t), level: l.level, source: l.source, text: l.text });
  }

  /** Sends what waits. A run calls it now and then, so its file grows as it goes; with nothing waiting it tells the
   * service the run still goes, which leaves a write stopped after 10 minutes without a request. */
  async flush(): Promise<void> {
    if (await this.#drain()) return;
    const [table] = this.#tables.keys();
    await this.#send(() => (table === undefined ? this.#writing.events([]) : this.#writing.rows(table, "")), true);
  }

  /** Sends the rows and records that wait, and says whether any did. */
  async #drain(): Promise<boolean> {
    let sent = false;
    for (const [id, pending] of this.#tables)
      if (pending.rows.length) {
        sent = true;
        await this.#sendRows(id, pending);
      }
    for (const kind of ["events", "parameters", "log"] as const)
      if (this.#records[kind].length) {
        sent = true;
        await this.#sendRecords(kind);
      }
    return sent;
  }

  /** Ends the file and answers its head. `change` edits the manifest last (the run's status and its end). */
  async finish(change?: (manifest: TomlTable) => void): Promise<FileHead> {
    await this.#drain();
    let manifest: TomlTable | undefined;
    if (change) {
      manifest = plain(this.#manifest);
      change(manifest);
      if (isTable(manifest.results)) {
        const { table: _, signal: __, ...results } = manifest.results;
        manifest.results = results;
      }
      manifest = plain(manifest);
    }
    return this.#send(() => this.#writing.finish(manifest), false);
  }

  /** Stops without a file. */
  stop(): Promise<void> {
    const stopped = this.#queue.then(() => this.#writing.stop());
    this.#queue = stopped.catch(() => {});
    return stopped;
  }

  /** `data`: rows or records, which the file can't do without. */
  #send<T>(request: () => Promise<T>, data: boolean): Promise<T> {
    const sent = this.#queue.then(() => {
      if (this.#failed) throw this.#failed;
      return request();
    });
    this.#queue = sent.catch((e) => {
      if (data) this.#failed ??= e;
    });
    return sent;
  }

  async #sendRows(id: string, pending: Pending): Promise<void> {
    const rows = pending.rows.splice(0);
    const { ids, types } = pending;
    // text is never in a frame: such a table's rows go as CSV
    const batch = types.includes("text")
      ? rows
          .map((r) =>
            csvLine(r.map((v, i) => (v === null ? null : types[i] === "f64" ? formatDouble(v as number) : String(v)))),
          )
          .join("")
      : ids.map((c, i) =>
          frameColumn(
            c,
            types[i],
            rows.map((r) => r[i]),
          ),
        );
    await this.#send(() => this.#writing.rows(id, batch), true);
  }

  async #record(kind: RecordKind, row: Record<string, unknown>): Promise<void> {
    this.#records[kind].push(row);
    if (this.#records[kind].length >= BATCH) await this.#sendRecords(kind);
  }

  async #sendRecords(kind: RecordKind): Promise<void> {
    const rows = this.#records[kind].splice(0);
    await this.#send(() => this.#writing[kind](rows), true);
  }
}
