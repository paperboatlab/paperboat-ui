// The pbr service's client (paperboat docs/pbr/api.md, `paperboat-pbr/0`): every route, from a page through its app
// server's relay (`pbrRelay`, app-server.js) or from Node against the service's own address. No app reads or writes a
// `.pbr` itself: it asks here. A method is a route; its answer is the route's, as the service gives it.
import { eventSocket } from "../workspace/eventSocket.ts";
import { PbrError, type PbrReason } from "./error.ts";
import { type Frame, type FrameColumn, readFrames, writeFrame } from "./frames.ts";
import { all, csvSideBySide, cut, inParts, LINE, rowsOf, sideBySide } from "./parts.ts";
import type {
  At,
  Change,
  Check,
  Comparison,
  Edited,
  EditMark,
  FileHead,
  FileManifest,
  FilePart,
  FileState,
  Find,
  Hello,
  Import,
  PbrKindEntry,
  Records,
  Signals,
  Source,
  Start,
  Subset,
  Written,
} from "./answers.ts";

/** What the service refused (api.md 1.4): `reason` is its code, `status` HTTP's, `part` the part to blame. */
export class PbrServiceError extends PbrError {
  readonly status: number;
  readonly part?: string;
  constructor(status: number, reason: PbrReason, message: string, part?: string) {
    super(reason, message);
    this.name = "PbrServiceError";
    this.status = status;
    if (part !== undefined) this.part = part;
  }
}

/** A subscription's source of server-sent events: `EventSource`'s own shape (in the page, an eventSocket). */
export type PbrEventSource = {
  addEventListener(type: string, listener: (e: { data: string }) => void): void;
  close(): void;
  onerror: ((e: unknown) => void) | null;
  /** 2 once it has given the stream up and will not ask again. */
  readonly readyState?: number;
};

export type PbrClientOptions = {
  /** Where the routes are: the app server's relay by default. */
  base?: string;
  /** A root's id, for a caller on the service's own socket (a relay pins its own). */
  root?: string;
  fetch?: typeof fetch;
  eventSource?: (url: string) => PbrEventSource;
};

/** The events a watched folder or file raises (api.md 4). */
export const PBR_EVENTS = [
  "writing",
  "grew",
  "finished",
  "stopped",
  "edited",
  "removed",
  "renamed",
  "stale",
  "current",
] as const;
export type PbrEventName = (typeof PBR_EVENTS)[number];
/** One event: its name and what it says (`path`, `kind`, and the event's own keys). */
export type PbrEvent = { event: PbrEventName; path: string; kind?: string; [key: string]: unknown };

type MakeSource = (url: string) => PbrEventSource;
const inThePage: MakeSource = (u) => eventSocket(u);

/** Tells `on` of each of the service's events that `source` raises. */
function hear(source: PbrEventSource, on: (e: PbrEvent) => void) {
  for (const name of PBR_EVENTS)
    source.addEventListener(`pbr.${name}`, (e) => on({ ...JSON.parse(e.data), event: name }));
}

/** A watch of one file on its folder's stream. `stop` is set once it has a stream of its own instead. */
type Watch = {
  path: string;
  on: (e: PbrEvent) => void;
  onError?: (e: unknown) => void;
  alone: () => () => void;
  stop?: () => void;
};

/** A folder's stream and the watches that share it. */
type Folder = { source: PbrEventSource; watches: Set<Watch> };

/** The folders' streams, by what makes a stream and by the folder's address. */
const shared = new WeakMap<MakeSource, Map<string, Folder>>();

/** Watches a file on the stream of its folder: a browser keeps six requests to one server open at most and a stream
 *  holds one for as long as it is open, so the watched files of a folder have one between them. A folder the service
 *  refuses from the start (it isn't there) leaves each watch a stream of its own file. */
function onFolder(make: MakeSource, address: string, watch: Watch): () => void {
  const streams = shared.get(make) ?? new Map<string, Folder>();
  shared.set(make, streams);
  let folder = streams.get(address);
  if (!folder) {
    const made: Folder = { source: make(address), watches: new Set() };
    const { source, watches } = made;
    let opened = false;
    source.addEventListener("open", () => {
      opened = true;
    });
    hear(source, (e) => {
      for (const w of watches) if (w.path === e.path) w.on({ ...e });
    });
    source.onerror = (error) => {
      for (const w of watches) w.onError?.(error);
      if (source.readyState !== 2 || streams.get(address) !== made) return;
      streams.delete(address); // the next watch of the folder asks anew
      if (!opened) for (const w of watches) w.stop = w.alone();
    };
    streams.set(address, made);
    folder = made;
  }
  const { source, watches } = folder;
  watches.add(watch);
  return () => {
    watches.delete(watch);
    if (watch.stop) return watch.stop();
    if (watches.size) return;
    source.close();
    if (streams.get(address)?.source === source) streams.delete(address);
  };
}

type Query = Record<string, string | number | boolean | readonly string[] | undefined>;
type Ask = {
  query?: Query;
  /** An object goes as JSON, text as CSV, bytes as `type` says. */
  body?: unknown;
  type?: string;
  headers?: Record<string, string>;
  /** The root of this one request, over the client's. */
  root?: string;
  signal?: AbortSignal;
};

const quoted = (etag: string) => (etag.startsWith('"') ? etag : `"${etag}"`);
const unquoted = (etag: string | null) => etag?.replace(/^"|"$/g, "") ?? "";

/** The name a download goes by, from its `Content-Disposition`. */
function downloadName(disposition: string | null): string {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition ?? "")?.[1];
  if (encoded) return decodeURIComponent(encoded);
  return /filename="([^"]*)"/i.exec(disposition ?? "")?.[1] ?? "";
}

/** A list of ids in one parameter, each percent-encoded by itself where it has to be, so that the comma of a matrix
 * element's id (`R[1,1]`, `x(1,2)`) ends none: the service splits at the commas and decodes each. */
const listed = (ids: readonly unknown[]) => ids.map((id) => String(id).replace(/[%,]/g, encodeURIComponent)).join(",");
/** What one more id of a list adds to an address, its comma with it. */
const cost = (id: string) => new URLSearchParams([["", listed([id])]]).toString().length + 2;

/** A client of the pbr service. */
export function pbrClient(options: PbrClientOptions = {}): PbrClient {
  return { ...routes(options), spool: (app) => pbrClient({ ...options, root: `spool:${app}` }) };
}

function routes(options: PbrClientOptions) {
  const base = (options.base ?? "/__paperboat/pbr").replace(/\/$/, "");
  const fetcher = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));

  const url = (route: string, query: Query = {}, root = options.root) => {
    const q = new URLSearchParams();
    if (root !== undefined) q.set("root", root);
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined) continue;
      q.set(k, Array.isArray(v) ? listed(v) : String(v));
    }
    const s = q.toString();
    return `${base}/${route}${s ? `?${s}` : ""}`;
  };

  /** `query` as it is when its address is short enough, else one for each part of its `columns`. */
  const parts = (route: string, query: Query): Query[] => {
    const { columns } = query;
    if (!Array.isArray(columns) || url(route, query).length <= LINE) return [query];
    const room = LINE - url(route, { ...query, columns: [] }).length;
    return cut(columns, room, cost).map((c) => ({ ...query, columns: c }));
  };

  /** The route's answer, or a `PbrServiceError` in the service's own words. */
  async function ask(method: string, route: string, { query, body, type, headers, root, signal }: Ask = {}) {
    const h: Record<string, string> = { ...headers };
    if (method !== "GET") h["Paperboat-Pbr"] = "0";
    let sent: BodyInit | undefined;
    if (typeof body === "string") {
      sent = body;
      h["Content-Type"] = type ?? "text/csv";
    } else if (body instanceof Uint8Array || (typeof Blob !== "undefined" && body instanceof Blob)) {
      sent = body as BodyInit;
      h["Content-Type"] = type ?? "application/octet-stream";
    } else if (body !== undefined) {
      sent = JSON.stringify(body);
      h["Content-Type"] = "application/json";
    }
    const res = await fetcher(url(route, query, root ?? options.root), { method, headers: h, body: sent, signal });
    if (res.ok) return res;
    const error = await res
      .json()
      .then((j) => (j as { error?: { code?: PbrReason; message?: string; part?: string } }).error)
      .catch(() => undefined);
    throw new PbrServiceError(
      res.status,
      error?.code ?? "io",
      error?.message ?? `the pbr service refused ${route} (${res.status})`,
      error?.part,
    );
  }
  const json = async <T>(method: string, route: string, a?: Ask) => (await ask(method, route, a)).json() as Promise<T>;

  /** A change to a saved file: what it made, and the manifest's new hash. */
  async function change(method: string, route: string, etag: string | undefined, a: Ask) {
    const res = await ask(method, route, { ...a, headers: etag ? { "If-Match": quoted(etag) } : {} });
    return { ...((await res.json()) as Edited), etag: unquoted(res.headers.get("ETag")) };
  }

  async function* frames(route: string, query: Query, signal?: AbortSignal): AsyncGenerator<Frame> {
    const res = await ask("GET", route, { query, signal });
    yield* readFrames(res.body ?? new Uint8Array(await res.arrayBuffer()));
  }

  const framesOf = (route: string) => (query: Query, signal?: AbortSignal) => all(frames(route, query, signal));

  /** Rows of many columns: the parts ask for the same rows, and their answers are one frame. A table still growing
   * ends where the first answer does, unless the rows are named. */
  async function* rowFrames(query: Query, signal?: AbortSignal): AsyncGenerator<Frame> {
    const [first, ...rest] = parts("results/rows", query);
    if (!rest.length) return yield* frames("results/rows", first!, signal);
    const ask = framesOf("results/rows");
    const head = query.rows === undefined ? [await ask(first!, signal)] : [];
    if (head.length && !rowsOf(head[0]!)) return;
    const answers = [...head, ...(await inParts(head.length ? rest : [first!, ...rest], ask, signal))];
    const whole = sideBySide(answers, rowsOf(answers[0]!));
    if (whole.rows) yield whole;
  }

  async function csvRows(query: Query, signal?: AbortSignal): Promise<string> {
    const [first, ...rest] = parts("results/rows", query);
    const text = async (q: Query, s?: AbortSignal) =>
      (await ask("GET", "results/rows", { query: q, signal: s })).text();
    if (!rest.length) return text(first!, signal);
    const head = query.rows === undefined ? [await text(first!, signal)] : [];
    const texts = [...head, ...(await inParts(head.length ? rest : [first!, ...rest], text, signal))];
    return csvSideBySide(texts);
  }

  /** Thinned columns keep their own times, so parts' frames only follow one another. A part thinned to a later end
   * than another would cut its buckets elsewhere: each takes `to` as `end` when the caller gives none. */
  async function* thinned(query: Query, end?: number, signal?: AbortSignal): AsyncGenerator<Frame> {
    const [first, ...rest] = parts("results/thin", query);
    if (!rest.length) return yield* frames("results/thin", first!, signal);
    const same = [first!, ...rest].map((q) => ({ ...q, to: q.to ?? end }));
    yield* (await inParts(same, framesOf("results/thin"), signal)).flat();
  }

  async function valuesAt(query: Query, signal?: AbortSignal): Promise<At> {
    const one = (q: Query, s?: AbortSignal) => json<At>("GET", "results/at", { query: q, signal: s });
    const split = parts("results/at", query);
    if (split.length === 1) return one(query, signal);
    const answers = await inParts(split, one, signal);
    return { t: answers[0]!.t, values: Object.assign({}, ...answers.map((a) => a.values)) };
  }

  /** One file's routes. */
  function open(path: string) {
    const one = <T>(route: string, query: Query = {}) => json<T>("GET", route, { query: { path, ...query } });
    type Range = { table?: string; columns?: readonly string[]; from?: number; to?: number };
    function manifest(): Promise<{ manifest: FileManifest; etag: string }>;
    function manifest(unless: string | undefined): Promise<{ manifest?: FileManifest; etag: string }>;
    async function manifest(unless?: string) {
      const res = await ask("GET", "manifest", { query: { path } });
      const etag = unquoted(res.headers.get("ETag"));
      if (unless && etag === unless) {
        await res.body?.cancel();
        return { etag };
      }
      return { manifest: (await res.json()) as FileManifest, etag };
    }
    return {
      path,
      /** The manifest as JSON, and its hash, which an edit takes. `unless`: the hash of one already read, whose text
       * is not read again; there is no `manifest` then. */
      manifest,
      /** The manifest's exact text. */
      async toml() {
        const res = await ask("GET", "manifest", { query: { path, as: "toml" } });
        return { text: await res.text(), etag: unquoted(res.headers.get("ETag")) };
      },
      parts: () => one<{ parts: FilePart[] }>("parts").then((a) => a.parts),
      check: () => one<Check>("check"),
      state: () => one<FileState>("state"),
      sources: () => one<{ sources: Source[] }>("sources").then((a) => a.sources),
      edits: () => one<{ edits: EditMark[] }>("edits").then((a) => a.edits),
      /** A part's bytes as they come, or those of a `range` (`bytes=0-99`). */
      part: (part: string, range?: string) =>
        ask("GET", "part", { query: { path, part }, headers: range ? { Range: range } : {} }),
      signals: () => one<Signals>("results/signals"),
      /** The exact rows of a table, `t` first: a time range, or `rows` (`"0-100"`). */
      rows: (q: Range & { rows?: string } = {}, signal?: AbortSignal) => rowFrames({ path, ...q }, signal),
      /** The same rows as CSV, the part's own text. */
      csv: (q: Range & { rows?: string } = {}, signal?: AbortSignal) => csvRows({ path, ...q, as: "csv" }, signal),
      /** Each bucket's first, lowest, highest and last sample, a frame (or more) a column (`frame.for`). `end` is the
       * table's last time as the caller knows it. */
      thin: ({ end, ...q }: Range & { buckets: number; end?: number }, signal?: AbortSignal) =>
        thinned({ path, ...q }, end, signal),
      /** Each column's value at `t`, by its signal's interpolation. */
      at: (t: number, q: { columns?: readonly string[]; side?: "left" | "right" } = {}, signal?: AbortSignal) =>
        valuesAt({ path, t, ...q }, signal),
      /** A page of events.csv, parameters.csv or log.csv. */
      records: (part: "events.csv" | "parameters.csv" | "log.csv", q: { offset?: number; limit?: number } = {}) =>
        one<Records>("results/records", { part, ...q }),
    };
  }

  /** A write the service has started: the file is there, being written, until `finish`. */
  function writing({ id, path, root }: { id: string; path: string; root: string }) {
    // a spool's write names its root; one in the pinned folder leaves it to the client or the relay
    const where = root.startsWith("spool:") ? root : undefined;
    const feed = <T>(method: string, route: string, a: Ask = {}) =>
      json<T>(method, `write/${id}${route}`, { ...a, root: where });
    const records = (kind: string) => (rows: Record<string, unknown>[]) =>
      feed<unknown>("POST", `/results/${kind}`, { body: { rows } });
    return {
      id,
      path,
      root,
      part: (part: string, bytes: string | Uint8Array | Blob, as: { type?: string; role?: string } = {}) =>
        feed<unknown>("PUT", "/part", { query: { part, ...as }, body: bytes, type: as.type }),
      append: (part: string, text: string) =>
        feed<unknown>("POST", "/append", { query: { part }, body: text, type: "text/plain" }),
      source: (from: string, role?: string) =>
        feed<{ path: string; sha256: string; bytes: number; copied: string | null }>("POST", "/source", {
          query: { from, role },
        }),
      table: (table: Record<string, unknown>, signals: Record<string, unknown>[]) =>
        feed<{ table: string; columns: string[] }>("POST", "/results/table", { body: { table, signals } }),
      /** A batch of rows, written whole or not at all: every column of the table, or CSV rows without a header. */
      rows: (table: string, batch: FrameColumn[] | string) =>
        feed<{ table: string; rows: number }>("POST", "/results/rows", {
          query: { table },
          body: typeof batch === "string" ? batch : writeFrame(batch),
          type: typeof batch === "string" ? "text/csv" : "application/vnd.paperboat.columns",
        }),
      events: records("events"),
      parameters: records("parameters"),
      log: records("log"),
      finish: (manifest?: Record<string, unknown>) =>
        feed<FileHead>("POST", "/finish", { body: manifest ? { manifest } : {} }),
      /** Stops without a file. */
      stop: () => ask("DELETE", `write/${id}`, { root: where }).then(() => {}),
    };
  }

  return {
    /** The service and root it asks: two files of one have their difference from it. */
    where: `${base}?${options.root ?? ""}`,
    hello: () => json<Hello>("GET", "hello"),
    limits: () => json<Record<string, number>>("GET", "limits"),
    kinds: () => json<{ kinds: PbrKindEntry[] }>("GET", "kinds").then((a) => a.kinds),
    kind: (kind: string) => json<PbrKindEntry>("GET", `kinds/${encodeURIComponent(kind)}`),
    head: (path: string) => json<FileHead>("GET", "head", { query: { path } }),
    /** Many heads at once; a file with none says why. */
    heads: (paths: readonly string[]) =>
      json<{ heads: (FileHead | { path: string; error: { code: PbrReason; message: string } })[] }>("POST", "heads", {
        body: { paths },
      }).then((a) => a.heads),
    open,
    /** The `.pbr` files of a folder, newest first; `spool` lists an app's kept runs. */
    find: ({ spool, ...query }: Find = {}) =>
      json<{ files: FileHead[] }>("GET", "find", { query, root: spool && `spool:${spool}` }).then((a) => a.files),
    /** Watches a folder or a file; the answer stops it. Watched files of one folder share one stream. */
    events(where: { dir?: string; path?: string }, on: (e: PbrEvent) => void, onError?: (e: unknown) => void) {
      const make = options.eventSource ?? inThePage;
      const alone = () => {
        const source = make(url("events", where));
        hear(source, on);
        if (onError) source.onerror = onError;
        return () => source.close();
      };
      const { dir, path } = where;
      if (dir !== undefined || !path) return alone();
      const folder = url("events", { dir: path.slice(0, Math.max(0, path.lastIndexOf("/"))) });
      return onFolder(make, folder, { path, on, onError, alone });
    },
    /** Starts a file, under a path or a name, in the folder or (`spool`) among an app's kept runs. */
    async write(start: Start) {
      return writing(await json<{ id: string; path: string; root: string }>("POST", "write", { body: start }));
    },
    /** Removes kept runs (on a `spool(app)` client): the one at `path`, or a group's, `""` those of no group. Answers
     *  the paths that went; one that is being written stays. */
    removeRuns: (which: { path: string } | { group: string }) =>
      json<{ removed: string[] }>("DELETE", "runs", { query: which }).then((a) => a.removed),
    /** Title, description, views and an app's extensions. */
    patch: (path: string, body: Change, etag?: string) => change("PATCH", "file", etag, { query: { path }, body }),
    /** Data edits, all or none (results.md, "Edits"). */
    edit: (path: string, body: Change & { ops: Record<string, unknown>[]; summary?: string }, etag?: string) =>
      change("POST", "edit", etag, { query: { path }, body }),
    /** Puts back what edit `edit` replaced, by default the newest one in force. */
    undo: (path: string, body: Change, { edit, etag }: { edit?: number; etag?: string } = {}) =>
      change("POST", "undo", etag, { query: { path, edit }, body }),
    /** A new file of some signals and a time range, from a file or a kept run: Save results…. */
    subset: (body: Subset, etag?: string) =>
      json<FileHead>("POST", "subset", { body, headers: etag ? { "If-Match": quoted(etag) } : {} }),
    /** An export as a download: its bytes and the name it goes by. */
    async export(
      path: string,
      q: { as: "csv" | "mat" | "pbr"; signals?: readonly string[]; from?: number; to?: number },
    ) {
      const res = await ask("GET", "export", { query: { path, ...q } });
      return { name: downloadName(res.headers.get("Content-Disposition")), blob: await res.blob() };
    },
    /** A CSV or MAT export written into the folder (a smaller `.pbr` is `subset`). */
    exportInto: (body: {
      path: string;
      as: "csv" | "mat";
      signals?: readonly string[];
      from?: number;
      to?: number;
      target: { path: string } | { name: string; dir?: string };
    }) => json<Written>("POST", "export", { body }),
    /** A CSV or MAT file made a `.pbr`: the bytes of one from the browser's computer, or `from` in the folder. */
    import({ file, ...q }: Import) {
      const units = q.units === undefined ? undefined : JSON.stringify(q.units);
      return json<FileHead>("POST", "import", { query: { ...q, units }, body: file, type: "application/octet-stream" });
    },
    compare: (a: string, b: string) => json<Comparison>("GET", "compare", { query: { a, b } }),
    /** `b` less `a` for one signal, thinned as `thin`. */
    difference: (
      a: string,
      b: string,
      signal: string,
      q: { from?: number; to?: number; buckets: number },
      abort?: AbortSignal,
    ) => frames("results/difference", { a, b, signal, ...q }, abort),
  };
}

export interface PbrClient extends ReturnType<typeof routes> {
  /** The same service on `app`'s kept runs: its routes read them, a path being a kept run's name. */
  spool(app: string): PbrClient;
}
export type PbrFile = ReturnType<PbrClient["open"]>;
export type PbrWriting = Awaited<ReturnType<PbrClient["write"]>>;
