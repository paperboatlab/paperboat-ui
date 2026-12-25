// Writing a Paperboat container (paperboat docs/pbr/container.md 1.6, 2.5, 5.1). `PbrWriter` writes the folder form
// into a store while it runs (the manifest first, `state = "writing"`, each part appended as it comes), then the
// canonical manifest with every part's size and hash, then the zip as a stream. `rewritePbr` writes a container again
// with a change, every part and key it doesn't touch kept as it was. The store is the app's: a folder on disk for a
// server (`.<name>.writing/`, then the zip to `.<name>.zipping` and a rename), memory in a page (`memoryStore`).
import { PbrError } from "./error.ts";
import type { Pbr } from "./container.ts";
import { CONTAINER_VERSION } from "./container.ts";
import { byUtf8, type ManifestLayout, type TomlTable, type TomlValue, writeManifest } from "./manifest.ts";
import { checkClashes, checkPath } from "./paths.ts";
import { Sha256 } from "./sha256.ts";
import { writeZip } from "./zip.ts";

/** Where the folder form is written: each file replaced whole, appended to, and read back as a stream. */
export interface PbrStore {
  write(path: string, data: Uint8Array): Promise<void>;
  append(path: string, data: Uint8Array): Promise<void>;
  open(path: string): Promise<ReadableStream<Uint8Array>>;
}

/** A store in memory: each file's chunks, as written. */
export type MemoryStore = PbrStore & { readonly files: Map<string, Uint8Array[]>; bytes(path: string): Uint8Array };

export function memoryStore(): MemoryStore {
  const files = new Map<string, Uint8Array[]>();
  const bytes = (path: string) => {
    const chunks = files.get(path);
    if (!chunks) throw new PbrError("missing", `no ${path} in the store`);
    if (chunks.length === 1) return chunks[0];
    const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.length;
    }
    files.set(path, [out]);
    return out;
  };
  return {
    files,
    bytes,
    write: async (path, data) => void files.set(path, [data.slice()]),
    append: async (path, data) => {
      const chunks = files.get(path);
      if (chunks) chunks.push(data.slice());
      else files.set(path, [data.slice()]);
    },
    open: async (path) => {
      const all = bytes(path);
      return new ReadableStream({
        start(c) {
          if (all.length) c.enqueue(all);
          c.close();
        },
      });
    },
  };
}

/** A part's media type and role, and any keys its kind adds to its `[[part]]` (a picture's `theme`). */
export type PbrPartInfo = { type: string; role: string; extra?: TomlTable };

/** A media type is text when it is `text/*`, TOML, JSON, NDJSON, SVG, or any `+json` or `+xml` (container.md 1.3). */
export function isTextType(type: string): boolean {
  return (
    type.startsWith("text/") ||
    ["application/toml", "application/json", "application/x-ndjson", "image/svg+xml"].includes(type) ||
    type.endsWith("+json") ||
    type.endsWith("+xml")
  );
}

const utf8 = new TextEncoder();
const asBytes = (data: string | Uint8Array) => (typeof data === "string" ? utf8.encode(data) : data);

type Written = { path: string; info: PbrPartInfo; hash: Sha256; bytes: number };

/** A container written: its manifest's text, its parts, the store holding the folder form, and its zip. */
export type PbrWritten = {
  manifest: string;
  parts: { path: string; type: string; role: string; bytes: number; sha256: string }[];
  store: PbrStore;
  /** The zip form, made from the store as it is read: the manifest first and stored, then every part in path order,
   * text deflated and binary stored, every entry dated 1980-01-01 00:00. */
  zip(): ReadableStream<Uint8Array>;
};

/** A part being written: append its bytes or text as they come, or write what it holds again. */
export type PbrPartWriter = {
  append(data: string | Uint8Array): Promise<void>;
  rewrite(data: string | Uint8Array): Promise<void>;
};

/** Writes a container: give the manifest (every key but `format`, `version`, `state` and `[[part]]`; with its
 * `kind` and `kind_version`), add parts, then `finish`. */
export class PbrWriter {
  readonly store: PbrStore;
  readonly #manifest: TomlTable;
  readonly #layout: ManifestLayout | undefined;
  readonly #asWritten: (manifest: TomlTable) => TomlTable;
  readonly #parts = new Map<string, Written>();
  #finished = false;

  /** `asWritten` gives the manifest that is written for the one given, each time it is (its texts less a secret). */
  constructor(options: {
    manifest: TomlTable;
    layout?: ManifestLayout;
    store?: PbrStore;
    asWritten?: (manifest: TomlTable) => TomlTable;
  }) {
    this.#manifest = options.manifest;
    this.#layout = options.layout;
    this.#asWritten = options.asWritten ?? ((manifest) => manifest);
    this.store = options.store ?? memoryStore();
    if (typeof options.manifest.kind !== "string") throw new PbrError("manifest", "the manifest names no kind");
  }

  /** Writes the manifest as it stands, `state = "writing"`: the parts listed without their sizes and hashes. */
  async begin(): Promise<void> {
    await this.store.write("manifest.toml", utf8.encode(this.#text("writing")));
  }

  /** Starts a part, to be appended to; the manifest is written again to list it. */
  async part(path: string, info: PbrPartInfo): Promise<PbrPartWriter> {
    if (this.#finished) throw new PbrError("io", "the container is finished");
    if (path === "manifest.toml" || this.#parts.has(path))
      throw new PbrError("path", `the part ${path} is written twice`);
    checkPath(path);
    checkClashes([...this.#parts.keys(), path]);
    const w: Written = { path, info, hash: new Sha256(), bytes: 0 };
    this.#parts.set(path, w);
    await this.store.write(path, new Uint8Array());
    await this.begin();
    return {
      append: async (data) => {
        const b = asBytes(data);
        w.hash.update(b);
        w.bytes += b.length;
        await this.store.append(path, b);
      },
      rewrite: async (data) => {
        const b = asBytes(data);
        w.hash = new Sha256();
        w.hash.update(b);
        w.bytes = b.length;
        await this.store.write(path, b);
      },
    };
  }

  /** Adds a whole part at once. */
  async add(path: string, info: PbrPartInfo, data: string | Uint8Array): Promise<void> {
    await (await this.part(path, info)).append(data);
  }

  /** Writes the manifest, `state = "complete"`, with every part's size and hash; returns the container. `change`
   * edits the manifest last (a table's `rows`, the run's status). */
  async finish(change?: (manifest: TomlTable) => void): Promise<PbrWritten> {
    this.#finished = true;
    change?.(this.#manifest);
    const done = [...this.#parts.values()].map((w) => ({
      path: w.path,
      type: w.info.type,
      role: w.info.role,
      bytes: w.bytes,
      sha256: w.hash.hex(),
    }));
    const text = this.#text("complete", done);
    await this.store.write("manifest.toml", utf8.encode(text));
    return written(text, done, this.store);
  }

  #text(state: "writing" | "complete", done?: { path: string; bytes: number; sha256: string }[]): string {
    const byPath = new Map(done?.map((d) => [d.path, d]));
    const part = [...this.#parts.values()].map((w) => {
      const d = byPath.get(w.path);
      const entry: TomlTable = { path: w.path, type: w.info.type };
      if (d) {
        entry.bytes = BigInt(d.bytes);
        entry.sha256 = d.sha256;
      }
      entry.role = w.info.role;
      return Object.assign(entry, w.info.extra);
    });
    const { format: _f, version: _v, state: _s, part: _p, ...rest } = this.#asWritten(this.#manifest);
    // a file with edit marks, or that says who chose to keep it, is container 1.1 (container.md 2.8, 2.2)
    const saved = (rest.origin as TomlTable | undefined)?.saved;
    const version = rest.edit === undefined && saved === undefined ? CONTAINER_VERSION : "1.1";
    const m: TomlTable = { format: "paperboat", kind: rest.kind, version, ...rest, state };
    if (part.length) m.part = part;
    return writeManifest(m, this.#layout);
  }
}

function written(manifest: string, parts: PbrWritten["parts"], store: PbrStore): PbrWritten {
  const sorted = [...parts].sort((a, b) => byUtf8(a.path, b.path));
  const mBytes = utf8.encode(manifest);
  return {
    manifest,
    parts: sorted,
    store,
    zip: () =>
      writeZip([
        { name: "manifest.toml", size: mBytes.length, deflate: false, open: async () => new Blob([mBytes]).stream() },
        ...sorted.map((p) => ({
          name: p.path,
          size: p.bytes,
          deflate: isTextType(p.type),
          open: () => store.open(p.path),
        })),
      ]),
  };
}

/** A change to a container: the manifest edited in place (a title, a view added), and parts replaced, added (with
 * their type and role) or removed (null). */
export type PbrChange = {
  manifest?: (manifest: TomlTable) => void;
  parts?: Record<string, { data: string | Uint8Array; info?: PbrPartInfo } | null>;
  layout?: ManifestLayout;
};

const clone = (v: TomlValue): TomlValue =>
  Array.isArray(v)
    ? v.map(clone)
    : typeof v === "object" && !(v instanceof Date)
      ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)]))
      : v;

/** Writes a container again with a change (container.md 5.1): every part it doesn't change is copied byte for byte,
 * listed or not; every key it doesn't change is written as it was read; only the changed parts' sizes and hashes are
 * new. The manifest is canonical, so a file a writer wrote keeps the same text for every key it didn't change. */
export async function rewritePbr(
  pbr: Pbr,
  change: PbrChange = {},
  store: PbrStore = memoryStore(),
): Promise<PbrWritten> {
  const m = clone(pbr.manifest) as TomlTable;
  change.manifest?.(m);
  const replaced = change.parts ?? {};
  const entries = (Array.isArray(m.part) ? m.part : []).filter(
    (p): p is TomlTable => typeof p === "object" && !Array.isArray(p) && !(p instanceof Date),
  );
  const byPath = new Map(entries.map((e) => [e.path as string, e]));
  const out: PbrWritten["parts"] = [];
  const paths = new Set(pbr.parts.map((p) => p.path));
  for (const path of Object.keys(replaced)) if (!paths.has(path)) paths.add(path);
  checkClashes(paths);
  for (const path of paths) {
    const r = replaced[path];
    if (r === null) {
      byPath.delete(path);
      continue;
    }
    if (r) {
      checkPath(path);
      const data = asBytes(r.data);
      await store.write(path, data);
      const e = byPath.get(path) ?? {};
      const info = r.info ?? { type: String(e.type ?? "application/octet-stream"), role: String(e.role ?? "") };
      const entry: TomlTable = {
        ...e,
        path,
        type: info.type,
        bytes: BigInt(data.length),
        sha256: new Sha256().update(data).hex(),
        role: info.role,
        ...info.extra,
      };
      byPath.set(path, entry);
      out.push({ path, type: info.type, role: info.role, bytes: data.length, sha256: entry.sha256 as string });
      continue;
    }
    await store.write(path, new Uint8Array());
    for await (const c of await pbr.open(path)) await store.append(path, c);
    const e = byPath.get(path);
    const part = pbr.part(path);
    out.push({
      path,
      type: String(e?.type ?? part?.type ?? "application/octet-stream"),
      role: String(e?.role ?? ""),
      bytes: part?.size ?? 0,
      sha256: String(e?.sha256 ?? ""),
    });
  }
  if (byPath.size) m.part = [...byPath.values()];
  else delete m.part;
  const text = writeManifest(m, change.layout);
  await store.write("manifest.toml", utf8.encode(text));
  return written(text, out, store);
}
