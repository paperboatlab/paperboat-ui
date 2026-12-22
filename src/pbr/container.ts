// Reading a Paperboat container (paperboat docs/pbr/container.md): the zip form or the folder form, from a `Blob`, a
// URL by Range, bytes in memory or a folder's listing. `readPbr` reads the directory and the manifest and checks the
// paths (refusing what 1.2 and 1.5 forbid); each part is then read on its own, as a stream, as text, or row by row as
// CSV, its hash checked as it goes by. A kind's reader (results) builds on it.
import { type PbrBytes, type PbrFolder, blobBytes, memoryBytes, urlBytes } from "./bytes.ts";
import { type CsvCell, CsvParser } from "./csv.ts";
import { PbrError } from "./error.ts";
import { CONTAINER_LAYOUT, MANIFEST_MAX, readManifest, type TomlTable, type TomlValue } from "./manifest.ts";
import { checkClashes, pathProblem } from "./paths.ts";
import { Sha256 } from "./sha256.ts";
import { checkMethod, readZipDirectory, zipEntryStream } from "./zip.ts";

/** The container version this library reads and writes. */
export const CONTAINER_VERSION = "1.0";

/** Where a container comes from: a URL (read by Range), a `Blob` or `File`, bytes, zip bytes at any offset, or the
 * folder form's listing. */
export type PbrInput = string | URL | Blob | Uint8Array | PbrBytes | PbrFolder;

export type ReadPbrOptions = {
  /** The kinds the caller reads, each with the kind version it knows (`{ results: "1.0" }`): a container of one of
   * them and the same major opens as that kind, any other as a container only (2.1). */
  kinds?: Readonly<Record<string, string>>;
  /** The fetch a URL is read with. */
  fetch?: typeof fetch;
};

/** A part's hash against its manifest: `unchecked` for a part not listed, or in a `writing` container. */
export type PbrHash = "ok" | "wrong" | "unchecked";

/** A file of the container but the manifest. `listed` when `[[part]]` names it; `entry` is that `[[part]]`. `hash`
 * is known once the part has been read through (or `check`ed). */
export type PbrPart = {
  path: string;
  listed: boolean;
  size: number;
  type?: string;
  role?: string;
  entry?: TomlTable;
  hash?: PbrHash;
};

/** `"1.0"` as `[1, 0]`, or undefined when it isn't major.minor. */
export function parseVersion(v: unknown): [number, number] | undefined {
  const m = typeof v === "string" ? /^(\d+)\.(\d+)$/.exec(v) : null;
  return m ? [Number(m[1]), Number(m[2])] : undefined;
}

/** Reads a container's directory and manifest. Throws a `PbrError` when it is refused: `not-container`, `path`,
 * `link`, `method`, `version` (with `needs`), or `zip`, `manifest`, `io` for a damaged file. */
export async function readPbr(from: PbrInput, options: ReadPbrOptions = {}): Promise<Pbr> {
  if (typeof from === "object" && "list" in from) return openFolder(from, options);
  let src: PbrBytes;
  if (typeof from === "string" || from instanceof URL) src = await urlBytes(from, options.fetch);
  else if (from instanceof Uint8Array) src = memoryBytes(from);
  else if (from instanceof Blob) src = blobBytes(from);
  else src = from;
  return openZip(src, options);
}

/** What a `.pbr`'s icon and app come from (container.md 6.1): its manifest's `kind` and `origin.app`, read from the
 * first entry (the directory and the manifest, never a part). Null when it isn't a container this reader opens (not one,
 * damaged, or a newer container major); another failure (the network) throws. */
export async function pbrHead(
  from: PbrInput,
  options: Pick<ReadPbrOptions, "fetch"> = {},
): Promise<{ kind: string; app?: string } | null> {
  try {
    const { kind, manifest } = await readPbr(from, options);
    const origin = manifest.origin;
    const app = isTable(origin) && typeof origin.app === "string" && origin.app ? origin.app : undefined;
    return app ? { kind, app } : { kind };
  } catch (e) {
    if (e instanceof PbrError && e.reason !== "io") return null;
    throw e;
  }
}

async function openZip(src: PbrBytes, options: ReadPbrOptions): Promise<Pbr> {
  const all = await readZipDirectory(src);
  if (all[0]?.name !== "manifest.toml")
    throw new PbrError("not-container", "not a Paperboat container: its first entry is not manifest.toml");
  const files = all.filter((e) => !e.dir);
  checkFiles(files.map((e) => ({ path: e.name, link: e.link })));
  for (const e of files) checkMethod(e);
  const byName = new Map(files.map((e) => [e.name, e]));
  const manifestEntry = files[0];
  if (manifestEntry.size > MANIFEST_MAX) throw new PbrError("manifest", "manifest.toml is larger than 1 MiB");
  const text = await streamText(await zipEntryStream(src, manifestEntry));
  const open = async (path: string) => {
    const e = byName.get(path);
    if (!e) throw new PbrError("missing", `no part ${path} in the container`);
    return zipEntryStream(src, e);
  };
  return new Pbr(
    "zip",
    text,
    files.slice(1).map((e) => ({ path: e.name, size: e.size })),
    open,
    options,
  );
}

async function openFolder(folder: PbrFolder, options: ReadPbrOptions): Promise<Pbr> {
  const files = await folder.list();
  checkFiles(files);
  const manifest = files.find((f) => f.path === "manifest.toml");
  if (!manifest) throw new PbrError("not-container", "not a Paperboat container: no manifest.toml");
  if (manifest.size > MANIFEST_MAX) throw new PbrError("manifest", "manifest.toml is larger than 1 MiB");
  const text = await streamText(await folder.open("manifest.toml"));
  const parts = files.filter((f) => f.path !== "manifest.toml").map((f) => ({ path: f.path, size: f.size }));
  const known = new Set(parts.map((p) => p.path));
  const open = (path: string) => {
    if (!known.has(path)) throw new PbrError("missing", `no part ${path} in the container`);
    return folder.open(path);
  };
  return new Pbr("folder", text, parts, open, options);
}

function checkFiles(files: { path: string; link?: boolean }[]) {
  for (const f of files) if (f.link) throw new PbrError("link", `${f.path} is a symbolic link`);
  for (const f of files) {
    const problem = pathProblem(f.path.endsWith("/") ? f.path.slice(0, -1) : f.path);
    if (problem) throw new PbrError("path", `the part ${JSON.stringify(f.path)}: ${problem}`);
  }
  checkClashes(files.map((f) => f.path));
}

async function streamText(s: ReadableStream<Uint8Array>): Promise<string> {
  const d = new TextDecoder("utf-8", { fatal: true });
  let out = "";
  try {
    for await (const chunk of s) out += d.decode(chunk, { stream: true });
    return out + d.decode();
  } catch (e) {
    if (e instanceof PbrError) throw e;
    if (e instanceof TypeError && /decode|encoded|utf/i.test(e.message))
      throw new PbrError("csv", "a text part is not UTF-8");
    throw new PbrError("io", (e as Error).message);
  }
}

const KNOWN_TOP = new Set(CONTAINER_LAYOUT.keys);

/** A container, its manifest read and its paths checked. Read its parts with `open`, `bytes`, `text` and `rows`. */
export class Pbr {
  /** The form it was read from. */
  readonly form: "zip" | "folder";
  /** The manifest as values (integers as `bigint`). */
  readonly manifest: TomlTable;
  /** The manifest's own text. */
  readonly manifestText: string;
  readonly kind: string;
  readonly version: string;
  readonly kindVersion: string;
  /** `writing` for a run that stopped before it ended (1.6): every text part is read up to its last whole line. */
  readonly state: "complete" | "writing";
  /** `kind` when the reader knows the kind at this major, `container` when it opens only as a container (2.1). */
  readonly opens: "kind" | "container";
  /** Every file but the manifest, in the container's order. */
  readonly parts: PbrPart[];
  /** Parts `[[part]]` lists that the container doesn't hold. */
  readonly absent: string[];
  /** What a container 1.0 reader doesn't know, kept and counted in a "not shown" line: `key <dotted path>`. A kind's
   * reader adds its own. */
  readonly unknown: string[];
  readonly #open: (path: string) => Promise<ReadableStream<Uint8Array>>;

  constructor(
    form: "zip" | "folder",
    text: string,
    files: { path: string; size: number }[],
    open: (path: string) => Promise<ReadableStream<Uint8Array>>,
    options: ReadPbrOptions,
  ) {
    this.form = form;
    this.manifestText = text;
    this.#open = open;
    const m = readManifest(text);
    this.manifest = m;
    if (m.format !== "paperboat")
      throw new PbrError("not-container", 'not a Paperboat container: its manifest has no format = "paperboat"');
    const version = parseVersion(m.version);
    if (!version)
      throw new PbrError("manifest", `the container's version ${JSON.stringify(m.version)} is not major.minor`);
    if (version[0] > 1)
      throw new PbrError(
        "version",
        `made by a newer Paperboat: container ${m.version} needs a newer reader`,
        m.version as string,
      );
    if (typeof m.kind !== "string") throw new PbrError("manifest", "the manifest names no kind");
    const kindVersion = parseVersion(m.kind_version);
    if (!kindVersion)
      throw new PbrError("manifest", `the kind's version ${JSON.stringify(m.kind_version)} is not major.minor`);
    this.kind = m.kind;
    this.version = m.version as string;
    this.kindVersion = m.kind_version as string;
    this.state = m.state === "writing" ? "writing" : "complete";
    const knows = parseVersion(options.kinds?.[m.kind]);
    this.opens = knows && knows[0] === kindVersion[0] ? "kind" : "container";

    const listed = new Map<string, TomlTable>();
    for (const p of Array.isArray(m.part) ? m.part : [])
      if (isTable(p) && typeof p.path === "string") listed.set(p.path, p);
    this.parts = files.map((f) => {
      const entry = listed.get(f.path);
      const part: PbrPart = { path: f.path, listed: !!entry, size: f.size };
      if (entry) {
        part.entry = entry;
        if (typeof entry.type === "string") part.type = entry.type;
        if (typeof entry.role === "string") part.role = entry.role;
        if (this.state === "writing") part.hash = "unchecked";
      } else part.hash = "unchecked";
      return part;
    });
    const held = new Set(files.map((f) => f.path));
    this.absent = [...listed.keys()].filter((p) => !held.has(p));
    this.unknown = containerUnknown(m);
  }

  /** The part at this path, or undefined. */
  part(path: string): PbrPart | undefined {
    return this.parts.find((p) => p.path === path);
  }

  /** A part's bytes as a stream, its hash checked as it goes by (the result in `part.hash` once it has ended). */
  async open(path: string): Promise<ReadableStream<Uint8Array>> {
    const part = this.part(path);
    const s = await this.#open(path);
    if (!part || part.hash === "unchecked" || typeof part.entry?.sha256 !== "string") return s;
    const want = part.entry.sha256;
    const h = new Sha256();
    return s.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, c) {
          h.update(chunk);
          c.enqueue(chunk);
        },
        flush() {
          part.hash = h.hex() === want ? "ok" : "wrong";
        },
      }),
    );
  }

  /** A part's bytes, whole. For a small part: a table is read with `rows`. */
  async bytes(path: string): Promise<Uint8Array> {
    const chunks: Uint8Array[] = [];
    let n = 0;
    for await (const c of await this.open(path)) {
      chunks.push(c);
      n += c.length;
    }
    const out = new Uint8Array(n);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  }

  /** A text part, whole, with `\r\n` read as `\n`; in a `writing` container, up to its last whole line. */
  async text(path: string): Promise<string> {
    const text = (await streamText(await this.open(path))).replaceAll("\r\n", "\n");
    if (this.state === "complete") return text;
    return text.slice(0, text.lastIndexOf("\n") + 1);
  }

  /** A CSV part's rows, the header first, read as they stream in (container.md 3); in a `writing` container a last
   * row cut short is left out (1.6). */
  async *rows(path: string): AsyncGenerator<CsvCell[]> {
    const parser = new CsvParser();
    const d = new TextDecoder("utf-8", { fatal: true });
    const stream = await this.open(path);
    try {
      for await (const chunk of stream) yield* parser.push(d.decode(chunk, { stream: true }));
      yield* parser.push(d.decode());
    } catch (e) {
      if (e instanceof TypeError && /decode|encoded|utf/i.test(e.message))
        throw new PbrError("csv", `${path} is not UTF-8`);
      throw e;
    }
    yield* parser.end(this.state === "complete");
  }

  /** Reads a part through to check its hash: `ok`, `wrong`, or `unchecked` (not listed, or a `writing` container). */
  async check(path: string): Promise<PbrHash> {
    const part = this.part(path);
    if (!part) throw new PbrError("missing", `no part ${path} in the container`);
    if (part.hash) return part.hash;
    for await (const _ of await this.open(path));
    return part.hash ?? "unchecked";
  }

  /** The first `[[source]]` whose role is one of these, the one that decides stale (2.3). */
  primarySource(roles: readonly string[]): TomlTable | undefined {
    const sources = Array.isArray(this.manifest.source) ? this.manifest.source : [];
    return sources.find((s): s is TomlTable => isTable(s) && roles.includes(s.role as string));
  }
}

/** The stale rule (container.md 2.3) for a source and the bytes of the file at its path now (undefined: not there):
 * `current` when they hash the same, `stale` when not, `missing` when the file isn't there. */
export function sourceState(source: TomlTable, now: Uint8Array | undefined): "current" | "stale" | "missing" {
  if (!now) return "missing";
  return `sha256:${new Sha256().update(now).hex()}` === source.sha256 ? "current" : "stale";
}

const isTable = (v: TomlValue | undefined): v is TomlTable =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);

/** The container's own unknown keys: at the top level (but the kind's section and the extensions), and inside its
 * sections (`origin.build`, `source[0].x`). Keys a kind adds to `[[part]]` are the kind's to count. */
function containerUnknown(m: TomlTable): string[] {
  const out: string[] = [];
  for (const k of Object.keys(m)) {
    if (k === m.kind || k === "extensions") continue;
    if (!KNOWN_TOP.has(k)) {
      out.push(`key ${k}`);
      continue;
    }
    const layout = CONTAINER_LAYOUT.sub?.[k];
    if (!layout || k === "part") continue;
    const v = m[k];
    const each = (t: TomlValue, at: string) => {
      if (!isTable(t)) return;
      for (const key of Object.keys(t)) if (!layout.keys?.includes(key)) out.push(`key ${at}.${key}`);
    };
    if (Array.isArray(v)) for (const [i, t] of v.entries()) each(t, `${k}[${i}]`);
    else each(v, k);
  }
  return out;
}
