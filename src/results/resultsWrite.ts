// Writing a results file (paperboat docs/pbr/results.md) on the container's writer: give the manifest, copy the
// sources, append each table's rows and the events, parameters and log as the run makes them, then finish. While it
// runs it is the folder form in the store (`state = "writing"`); `finish` writes the canonical manifest, with each
// table's part and rows and each copied source's hash, and gives the zip. What looks like a key, a token or a password
// is written as `[removed]` in every text it is given (container.md 5.6), and the log's last line says how many were.
import { csvLine } from "../pbr/csv.ts";
import { PbrError } from "../pbr/error.ts";
import { type TomlTable, type TomlValue, tomlDate } from "../pbr/manifest.ts";
import { formatDouble } from "../pbr/numbers.ts";
import {
  Followed,
  holdsSecret,
  removeManifestSecrets,
  removeSecrets,
  removeSecretValue,
  secretBy,
} from "../pbr/secrets.ts";
import { Sha256 } from "../pbr/sha256.ts";
import { type PbrPartWriter, type PbrStore, type PbrWritten, PbrWriter } from "../pbr/write.ts";
import {
  EVENTS_COLUMNS,
  LOG_COLUMNS,
  PARAMETERS_COLUMNS,
  RESULTS_LAYOUT,
  RESULTS_VERSION,
  SIGNAL_TYPES,
  type SignalType,
  signalColumns,
  spell,
  textTypeOf,
} from "./resultsLayout.ts";

/** A cell to write: a double for `f64` and `t`, an integer (`bigint`, or a safe whole `number`) for `i64`, a
 * boolean, text; null (or undefined) is missing. */
export type ResultsValue = number | bigint | boolean | string | null | undefined;

export type ResultsEvent = {
  t: number;
  kind: string;
  name: string;
  value?: string | null;
  note?: string | null;
  /** The id of the signal it belongs to (results 1.1); absent for the run's. */
  signal?: string | null;
};
export type ResultsParameter = {
  kind: string;
  name: string;
  /** Spelt by `type` when not text already: a double canonically, an integer as digits, a boolean as 0 or 1. */
  value: ResultsValue;
  type: SignalType;
  unit?: string | null;
  path?: string | null;
  description?: string | null;
};
export type ResultsLogLine = {
  wall: Date | string;
  t?: number | null;
  level: string;
  source: string;
  text: string;
};

/** A table being written: `row` appends one, its cells in the order the table was started with. */
export type ResultsTableWriter = { row(cells: readonly ResultsValue[]): Promise<void>; readonly rows: number };

/** The sources a writer copies by default, in all, before zipping (container.md 4.1). */
export const COPY_LIMIT = 8 * 1024 * 1024;
/** log.csv keeps its first and last lines (container.md 4.5). */
export const LOG_FIRST = 10_000;
export const LOG_LAST = 1_000;

const isTable = (v: TomlValue | undefined): v is TomlTable =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);
const clone = (v: TomlValue): TomlValue =>
  Array.isArray(v)
    ? v.map(clone)
    : isTable(v)
      ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)]))
      : v;

/** A part of rows, buffered and appended in chunks of about 64 KiB. */
class Rows {
  #part: Promise<PbrPartWriter>;
  #buffer = "";
  constructor(part: Promise<PbrPartWriter>, header: readonly string[]) {
    this.#part = part;
    this.#buffer = csvLine(header);
  }
  async add(line: string) {
    this.#buffer += line;
    if (this.#buffer.length > 65536) await this.flush();
  }
  async flush() {
    if (!this.#buffer) return;
    const text = this.#buffer;
    this.#buffer = "";
    await (await this.#part).append(text);
  }
}

/** events.csv. Its `signal` column comes with the first event that has one, the rows before it written again. */
class Events {
  #part: Promise<PbrPartWriter>;
  /** The rows so far while none belongs to a signal; null once the column is there. */
  #plain: (string | null)[][] | null = [];
  #buffer = csvLine(EVENTS_COLUMNS);
  constructor(part: Promise<PbrPartWriter>) {
    this.#part = part;
  }
  async add(row: (string | null)[], signal: string | null) {
    if (signal !== null && this.#plain) {
      const all = [[...EVENTS_COLUMNS, "signal"], ...this.#plain.map((r) => [...r, null])];
      this.#plain = null;
      this.#buffer = "";
      await (await this.#part).rewrite(all.map(csvLine).join(""));
    }
    this.#plain?.push(row);
    this.#buffer += csvLine(this.#plain ? row : [...row, signal]);
    if (this.#buffer.length > 65536) await this.flush();
  }
  async flush() {
    if (!this.#buffer) return;
    const text = this.#buffer;
    this.#buffer = "";
    await (await this.#part).append(text);
  }
}

/** Writes a results file. `manifest` is what the caller knows (origin, environment, sources, components, seeds, the
 * `[results]` section with its tables and signals, views, title, extensions): no `format`, `kind`, versions, `state` or
 * `[[part]]`, no table's `part` or `rows`, no copied source's hash or size: the writer adds them. */
export class ResultsWriter {
  readonly #manifest: TomlTable;
  readonly #writer: PbrWriter;
  readonly #tables = new Map<string, { rows: Rows; count: number }>();
  #events?: Events;
  /** events.csv is written one step after another, in the order asked: an event may have to write the file again. */
  #eventsDone: Promise<unknown> = Promise.resolve();
  #parameters?: Rows;
  /** The caller said which results version it writes; else the lowest that has everything is written. */
  readonly #versionGiven: boolean;
  #log?: Rows;
  #logCount = 0;
  #logTail: { wall: string; line: string }[] = [];
  #logSkipped?: { wall: string; count: number };
  /** The secrets left out of the rows, and of the manifest as it was last written. */
  #removed = 0;
  #manifestRemoved = 0;
  /** The wall time of the first log line one was left out of. */
  #removedWall?: string;
  /** A private key goes on in the log's next line. */
  #keyOpen = false;
  /** The sources that hold a secret. */
  #notCopied: string[] = [];
  /** The values removed for their names. */
  readonly #followed = new Followed();
  #copied = 0;
  readonly #copyLimit: number;
  #begun?: Promise<void>;
  #finished = false;

  constructor(options: { manifest: TomlTable; store?: PbrStore; copyLimit?: number }) {
    const m = clone(options.manifest) as TomlTable;
    this.#versionGiven = m.kind_version !== undefined;
    this.#manifest = { kind: "results", kind_version: "1.0", ...m };
    if (!isTable(this.#manifest.results)) this.#manifest.results = {};
    const signals = (this.#manifest.results as TomlTable).signal;
    if (
      Array.isArray(signals) &&
      signals.filter(isTable).some((s) => s.labels !== undefined || s.start_date !== undefined)
    )
      this.#needs11();
    this.#copyLimit = options.copyLimit ?? COPY_LIMIT;
    this.#writer = new PbrWriter({
      manifest: this.#manifest,
      layout: RESULTS_LAYOUT,
      store: options.store,
      asWritten: (manifest) => {
        removeManifestSecrets(manifest, this.#followed); // first: what any of it names, in all of it
        const said = removeManifestSecrets(manifest, this.#followed);
        this.#manifestRemoved = said.n;
        return said.manifest;
      },
    });
  }

  /** A setting as it is written, its secrets counted. */
  #setting(value: string, name?: string, follow = true): string {
    const { text, n } = removeSecretValue(value, name, this.#followed, follow);
    this.#removed += n;
    return text;
  }

  /** The file uses something of results 1.1. */
  #needs11() {
    const given = String(this.#manifest.kind_version);
    if (given === "1.0" && this.#versionGiven)
      throw new PbrError("manifest", "signal labels, start_date and events of a signal need kind_version 1.1");
    if (given === "1.0") this.#manifest.kind_version = RESULTS_VERSION;
  }

  get store(): PbrStore {
    return this.#writer.store;
  }

  /** Writes the manifest as it stands, `state = "writing"`; the first part written does it too. */
  begin(): Promise<void> {
    this.#begun ??= this.#writer.begin();
    return this.#begun;
  }

  /** Copies a source that made the run (container.md 4.1): its `[[source]]` (by `path`, added when the manifest has
   * none) gets its hash and size, and `copied` when it is plain text within the copy limit; a binary source, one that
   * holds a secret, or one past the limit, is listed by its hash only. `copied` defaults to `sources/<path>`. */
  async source(path: string, data: string | Uint8Array, copied = `sources/${path}`): Promise<void> {
    await this.begin();
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    let text = typeof data === "string";
    if (!text) {
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        text = !bytes.includes(0);
      } catch {
        text = false;
      }
    }
    const list = (Array.isArray(this.#manifest.source) ? this.#manifest.source : []).filter(isTable);
    let entry = list.find((s) => s.path === path);
    if (!entry) {
      entry = { path };
      list.push(entry);
    }
    this.#manifest.source = list;
    entry.sha256 = `sha256:${new Sha256().update(bytes).hex()}`;
    entry.bytes = BigInt(bytes.length);
    let fits = text && this.#copied + bytes.length <= this.#copyLimit;
    if (fits && holdsSecret(data, path, this.#followed)) {
      this.#notCopied.push(path);
      fits = false;
    }
    if (fits) {
      this.#copied += bytes.length;
      entry.copied = copied;
      await this.#writer.add(copied, { type: textTypeOf(copied), role: "source" }, bytes);
    } else delete entry.copied;
  }

  /** Starts a table of the manifest's `[[results.table]]`: its columns in the order to write, `t` first, each a
   * signal's column (`pos[1]` for a vector's first element). */
  async table(id: string, columns: readonly string[]): Promise<ResultsTableWriter> {
    await this.begin();
    const results = this.#manifest.results as TomlTable;
    const entry = (Array.isArray(results.table) ? results.table : []).filter(isTable).find((t) => t.id === id);
    if (!entry) throw new PbrError("manifest", `no table ${id} in the manifest's [[results.table]]`);
    if (this.#tables.has(id)) throw new PbrError("manifest", `the table ${id} is written twice`);
    if (columns[0] !== "t") throw new PbrError("manifest", `the table ${id}'s first column is not t`);
    const types = new Map<string, SignalType>([["t", "f64"]]);
    for (const s of (Array.isArray(results.signal) ? results.signal : []).filter(isTable)) {
      if (s.table !== id) continue;
      const type = (typeof s.type === "string" ? s.type : "f64") as SignalType;
      const shape = Array.isArray(s.shape) ? s.shape.map(Number) : undefined;
      for (const c of signalColumns(String(s.id), shape)) types.set(c, SIGNAL_TYPES.includes(type) ? type : "text");
    }
    const kinds = columns.map((c) => {
      const t = types.get(c);
      if (!t) throw new PbrError("manifest", `the table ${id} has no signal with the column ${c}`);
      return t;
    });
    const path = typeof entry.part === "string" ? entry.part : `tables/${id}.csv`;
    entry.part = path;
    const state = { rows: new Rows(this.#writer.part(path, { type: "text/csv", role: "table" }), columns), count: 0 };
    this.#tables.set(id, state);
    /** A text column's last cell, what of it is written and how many values were followed then: a text is looked at,
     * and counted, as it changes, and looked at again when one more value is followed. */
    const last = columns.map(() => ({ given: "", text: "", followed: 0 }));
    const written = (v: ResultsValue, i: number) => {
      const given = spell(v, kinds[i]);
      if (given === null || kinds[i] !== "text") return given;
      const was = last[i];
      if (given !== was.given || was.followed !== this.#followed.count) {
        const { text, n } = removeSecretValue(given, columns[i], this.#followed);
        if (given !== was.given || text !== was.text) this.#removed += n;
        last[i] = { given, text, followed: this.#followed.count };
      }
      return last[i].text;
    };
    return {
      row: async (cells) => {
        if (cells.length !== columns.length)
          throw new PbrError("csv", `a row of ${cells.length} cells for the table ${id} of ${columns.length} columns`);
        state.count++;
        await state.rows.add(csvLine(cells.map(written)));
      },
      get rows() {
        return state.count;
      },
    };
  }

  /** Appends an event to events.csv. */
  event(e: ResultsEvent): Promise<void> {
    return this.#inTurn(() => this.#addEvent(e));
  }

  #inTurn(step: () => Promise<void> | undefined): Promise<void> {
    const done = this.#eventsDone.then(step);
    this.#eventsDone = done.catch(() => {}); // the one who asked hears it; the next step still has its turn
    return done;
  }

  async #addEvent(e: ResultsEvent): Promise<void> {
    await this.begin();
    const signal = e.signal ?? null;
    if (signal !== null && this.#manifest.kind_version === "1.0") {
      this.#needs11();
      await this.#writer.begin(); // a run that stops must say 1.1 before the column is there
    }
    this.#events ??= new Events(this.#writer.part("events.csv", { type: "text/csv", role: "events" }));
    const said = (text: string | null | undefined, name?: string, follow = true) =>
      text ? this.#setting(text, name, follow) : (text ?? null);
    await this.#events.add(
      [formatDouble(e.t), said(e.kind, "", false), said(e.name, "", false), said(e.value, e.name), said(e.note)],
      signal,
    );
  }

  /** Appends a parameter, initial state, variable, prop or setting to parameters.csv. */
  async parameter(p: ResultsParameter): Promise<void> {
    await this.begin();
    this.#parameters ??= new Rows(
      this.#writer.part("parameters.csv", { type: "text/csv", role: "parameters" }),
      PARAMETERS_COLUMNS,
    );
    const given = typeof p.value === "string" ? p.value : spell(p.value, p.type);
    const value = given !== null && p.type === "text" ? this.#setting(given, secretBy(p.name, p.path)) : given;
    const description = p.description ? this.#setting(p.description) : (p.description ?? null);
    await this.#parameters.add(csvLine([p.kind, p.name, value, p.type, p.unit ?? null, p.path ?? null, description]));
  }

  /** Appends a line to log.csv: the first 10 000 are written as they come, then only the last 1 000 are kept, with a
   * line between (`info`, source `log`, the wall time of the first line left out) that says how many were. */
  async log(l: ResultsLogLine): Promise<void> {
    await this.begin();
    const wall = tomlDate(typeof l.wall === "string" ? new Date(l.wall) : l.wall); // in UTC, however it was given
    const source = removeSecrets(l.source);
    const text = removeSecrets(l.text, this.#keyOpen, this.#followed);
    this.#keyOpen = text.open;
    if (source.n + text.n) {
      this.#removed += source.n + text.n;
      this.#removedWall ??= wall;
    }
    const line = csvLine([
      wall,
      l.t === null || l.t === undefined ? null : formatDouble(l.t),
      l.level,
      source.text,
      text.text,
    ]);
    const log = this.#logRows();
    if (this.#logCount++ < LOG_FIRST) return log.add(line);
    this.#logTail.push({ wall, line });
    if (this.#logTail.length > LOG_LAST) {
      const out = this.#logTail.shift();
      this.#logSkipped ??= { wall: out?.wall ?? wall, count: 0 };
      this.#logSkipped.count++;
    }
  }

  #logRows(): Rows {
    this.#log ??= new Rows(this.#writer.part("log.csv", { type: "text/csv", role: "log" }), LOG_COLUMNS);
    return this.#log;
  }

  /** Writes what is buffered to the store (a run calls it now and then, so a crash loses little). */
  async flush(): Promise<void> {
    for (const t of this.#tables.values()) await t.rows.flush();
    await this.#inTurn(() => this.#events?.flush());
    await this.#parameters?.flush();
    await this.#log?.flush();
  }

  /** A line of the writer's own in log.csv. */
  #logOwn(wall: string, text: string): Promise<void> {
    return this.#logRows().add(csvLine([wall, null, "info", "log", text]));
  }

  /** Ends the file: the tables' rows counted, the manifest written complete with every part's hash, and the zip.
   * `change` edits the manifest last (the run's status and its end). */
  async finish(change?: (manifest: TomlTable) => void): Promise<PbrWritten> {
    if (this.#finished) throw new PbrError("io", "the results file is finished");
    this.#finished = true;
    await this.begin();
    const results = this.#manifest.results as TomlTable;
    for (const t of (Array.isArray(results.table) ? results.table : []).filter(isTable)) {
      const w = this.#tables.get(String(t.id));
      if (w) t.rows = BigInt(w.count);
    }
    change?.(this.#manifest);
    await this.#writer.begin(); // the manifest as it stays: its secrets are counted
    if (this.#log && this.#logSkipped)
      await this.#logOwn(this.#logSkipped.wall, `${this.#logSkipped.count} lines left out`);
    for (const { line } of this.#logTail) await this.#log?.add(line);
    const created = this.#manifest.created instanceof Date ? this.#manifest.created : new Date();
    for (const path of this.#notCopied)
      await this.#logOwn(tomlDate(created), `${path} not copied: it holds what looks like a secret`);
    const removed = this.#removed + this.#manifestRemoved;
    if (removed)
      await this.#logOwn(
        this.#removedWall ?? tomlDate(created),
        `${removed} secret${removed === 1 ? "" : "s"} removed`,
      );
    await this.flush();
    return this.#writer.finish();
  }
}
