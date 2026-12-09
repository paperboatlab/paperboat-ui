// Shared by the pbr tests: where the conformance fixtures are (test/fixtures/pbr, a copy pinned to a paperboat commit
// by its PIN), and a double's IEEE 754 bits as the fixtures write them (16 lower-case hex digits).
import { createReadStream, lstatSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import type { PbrFolder, PbrFolderEntry } from "../../src/pbr/bytes.ts";
import { type TomlValue, tomlDate } from "../../src/pbr/manifest.ts";

export const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "pbr");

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
