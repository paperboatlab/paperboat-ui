// Shared by the pbr tests: where the conformance fixtures are (test/fixtures/pbr, a copy pinned to a paperboat commit
// by its PIN), and a double's IEEE 754 bits as the fixtures write them (16 lower-case hex digits).
import { createReadStream, lstatSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import type { PbrFolder, PbrFolderEntry } from "../../src/pbr/bytes.ts";
import { type TomlValue, tomlDate } from "../../src/pbr/manifest.ts";

export const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "pbr");

// Cases of container 1.1 and results 1.1 and 1.2 (edit marks, TOML 1.1 refused, series), which the TypeScript library
// doesn't read or write yet: it moves to /pbr/node (paperboat-ui#367), which takes them up and empties this list.
const NOT_YET = [
  "read/container/edited",
  "read/container/toml-1-1",
  "read/container/undone",
  "read/results/series",
  "write/edit-data",
  "write/edit-meta",
  "write/edit-twice",
  "write/edit-whole",
  "write/series",
  "write/subset",
  "write/undo",
  "write/undo-whole",
];
/** Whether a fixture's path is in a case the library doesn't take yet. */
export const notYet = (path: string) => NOT_YET.some((c) => path === c || path.startsWith(`${c}/`));

/** A fixture file's text. */
export const fixtureText = (path: string) => readFileSync(join(FIXTURES, path), "utf8");

/** A double's bits as 16 lower-case hex digits. */
export function bitsOf(x: number): string {
  const v = new DataView(new ArrayBuffer(8));
  v.setFloat64(0, x);
  return v.getBigUint64(0).toString(16).padStart(16, "0");
}

/** The double whose bits these are. */
export function fromBits(bits: string): number {
  const v = new DataView(new ArrayBuffer(8));
  v.setBigUint64(0, BigInt(`0x${bits}`));
  return v.getFloat64(0);
}

/** Two doubles are the same when their bits are, except that any NaN equals any NaN (conformance/README.md). */
export const sameDouble = (a: number, bits: string) =>
  Number.isNaN(a) ? Number.isNaN(fromBits(bits)) : bitsOf(a) === bits;

/** The folder form on disk, as a `PbrFolder` (an app server would give its own listing). */
export function diskFolder(root: string): PbrFolder {
  const walk = (dir: string): PbrFolderEntry[] =>
    readdirSync(join(root, dir), { withFileTypes: true }).flatMap((d) => {
      const path = dir ? `${dir}/${d.name}` : d.name;
      if (d.isDirectory()) return walk(path);
      return [{ path, size: lstatSync(join(root, path)).size, link: d.isSymbolicLink() }];
    });
  return {
    list: async () => walk(""),
    open: async (path) => Readable.toWeb(createReadStream(join(root, path))) as ReadableStream<Uint8Array>,
  };
}

/** Every case folder under a fixtures folder (`read/container`), by name. */
export const casesOf = (dir: string) =>
  readdirSync(join(FIXTURES, dir), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .filter((name) => !notYet(`${dir}/${name}`))
    .sort();

/** A manifest's values as the fixtures' expected.json writes them: doubles by their bits, dates as `{datetime}`. */
export function asExpected(v: TomlValue): unknown {
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number") return { f64: bitsOf(v) };
  if (v instanceof Date) return { datetime: tomlDate(v) };
  if (Array.isArray(v)) return v.map(asExpected);
  if (typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, asExpected(x)]));
  return v;
}

/** A value of an input.json as the library takes it: an integer as a `bigint`, `{f64}` as a double, `{datetime}` as
 * a `Date`. */
export function fromInput(v: unknown): TomlValue {
  if (typeof v === "number") return BigInt(v);
  if (Array.isArray(v)) return v.map(fromInput);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.f64 === "string" && Object.keys(o).length === 1) return fromBits(o.f64);
    if (typeof o.datetime === "string" && Object.keys(o).length === 1) return new Date(o.datetime);
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, fromInput(x)]));
  }
  return v as TomlValue;
}

/** Every file of a folder, as {path: bytes}. */
export function filesOf(root: string, dir = ""): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  for (const d of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = dir ? `${dir}/${d.name}` : d.name;
    if (d.isDirectory()) for (const [p, b] of filesOf(root, path)) out.set(p, b);
    else out.set(path, readFileSync(join(root, path)));
  }
  return out;
}
