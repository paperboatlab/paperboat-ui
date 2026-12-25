// What the pbr service's routes take and give (paperboat docs/pbr/api.md), as JSON: the names are the protocol's, so
// they are not the kit's camel case. A double that isn't finite is the string "NaN", "Inf" or "-Inf" (api.md 1.3).

/** A cell of an answer: a number (or one of those three strings), an `i64` past 2^53 as a string, null when missing. */
export type PbrValue = number | string | boolean | null;

export type Hello = {
  protocol: string;
  version: string;
  container: { reads: string; writes: string };
  kinds: { kind: string; kind_version: string; label: string; served: boolean }[];
  /** What an earlier service may not serve, those it does (`difference`, `export`, `import`); Paperboat 0.14 has
   * none. */
  features?: string[];
  limits: Record<string, number>;
};

/** A kind's registry file as JSON (api.md 5). */
export type PbrKindEntry = { kind: string; kind_version: string; label: string; [key: string]: unknown };

/** What a file is, read from its first entry. */
export type FileHead = {
  path: string;
  form: "zip" | "folder";
  kind: string;
  label: string;
  icon: string;
  title?: string;
  state: "complete" | "writing" | "stopped";
  created: string;
  version: string;
  kind_version: string;
  origin: { app: string; app_version?: string; saved?: "auto" | "user" };
  /** The app it opens in. */
  opens?: string;
  /** Whether it shows as Edited: a data edit is in force (container.md 2.8). */
  edited: boolean;
  edits: { marks: number; data: number };
  etag: string;
  bytes: number;
};

/** The manifest as JSON: TOML's names, dates as RFC 3339 strings, unknown keys kept. */
export type FileManifest = { format: string; kind: string; version: string; [key: string]: unknown };

export type FilePart = {
  path: string;
  type: string;
  role: string | null;
  bytes: number;
  sha256: string;
  listed: boolean;
  hash: "ok" | "wrong" | "unchecked";
};

export type Check = {
  ok: boolean;
  problems: { level: "error" | "warning" | "note"; code: string; part?: string; message: string }[];
};

export type FileState = {
  state: FileHead["state"];
  stale: "current" | "stale" | "missing" | "none";
  source: { path: string; role: string } | null;
  edited: boolean;
  newer: { fields: number };
};

export type Source = {
  path: string;
  role: string;
  sha256: string;
  bytes: number;
  copied: string | null;
  state: "current" | "stale" | "missing";
};

export type Signals = {
  tables: { id: string; kind: string; unit: string; rows: number; first: PbrValue; last: PbrValue }[];
  signals: {
    id: string;
    name: string | null;
    unit: string | null;
    display_unit: string | null;
    path: string | null;
    description: string | null;
    type: "f64" | "i64" | "bool" | "text";
    shape: number[] | null;
    columns: string[];
    interpolation: string;
    table: string;
  }[];
};

export type At = { t: number; values: Record<string, PbrValue> };

export type Records = { part: string; rows: Record<string, PbrValue>[]; next: number | null };

/** A mark as JSON: the `[[edit]]` entry, each key as it is in the file. */
export type Mark = {
  at: string;
  app: string;
  app_version?: string;
  via: string;
  /** Who: `user@host`, the computer's, or a shared hub's guest. */
  by: string;
  what: "data" | "meta" | "subset" | "parts" | "undo";
  summary: string;
  note?: string;
  spans?: { table: string; from: number; to: number }[];
  [key: string]: unknown;
};

/** A mark of a file, its number and what may be done with it. */
export type EditMark = Mark & { n: number; in_force: boolean; undoable: boolean };

/** What an edit made: its number (0 with a null mark when it changed nothing). */
export type Edited = { edit: number; mark: Mark | null };

/** What every change names: the app, and the user's words. */
export type Change = { app: string; app_version?: string; note?: string; [key: string]: unknown };

export type Subset = {
  app: string;
  app_version?: string;
  note?: string;
  source: { path: string } | { spool: string; run: string };
  /** `over: false`: only where nothing is, else the service answers `exists` and the file there stays as it was. */
  to: { path: string; over?: boolean } | { name: string; dir?: string };
  signals?: readonly string[];
  range?: readonly [number, number];
  parameters?: boolean;
  /** Without the parameters of these kinds (results.md, "parameters.csv"). */
  drop_parameters?: readonly string[];
  saved?: "user";
};

export type Start = {
  kind: string;
  manifest: { origin: { app: string; [key: string]: unknown }; [key: string]: unknown };
  path?: string;
  name?: string;
  dir?: string;
  auto?: boolean;
  /** Among this app's kept runs instead of the folder, keeping `keep` of them. */
  spool?: string;
  keep?: number;
  /** Any text, a model's name: `keep` is then of the runs under it, counted by themselves. */
  group?: string;
};

export type Find = {
  dir?: string;
  kind?: string;
  source?: string;
  app?: string;
  since?: string;
  until?: string;
  state?: FileHead["state"];
  edited?: boolean;
  deep?: boolean;
  /** An app's kept runs instead of the folder. */
  spool?: string;
};

export type Import = ({ target: string } | { name: string; dir?: string }) & {
  as: "csv" | "mat";
  /** `target` is written over when something is there; `name` in `dir` (`runs` unless said) makes a new file, under a
   * free name by the naming rule. */
  /** The file's bytes, or `from`, a file in the folder. */
  file?: Blob | Uint8Array;
  from?: string;
  /** omc's `_init.xml`, a file in the folder. */
  init?: string;
  title?: string;
  app?: string;
  units?: Record<string, string>;
};

export type Written = { path: string; bytes: number; sha256: string };

export type Comparison = {
  tables: { id: string; identical: boolean }[];
  signals: {
    id: string;
    in: "both" | "a" | "b";
    same_unit: boolean | null;
    max_diff: PbrValue;
    at: PbrValue;
    first_diff: PbrValue;
  }[];
  reference: { pass: boolean; signals: { id: string; pass: boolean }[] } | null;
};
