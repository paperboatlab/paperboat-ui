// Shared by the pbr tests: where the conformance fixtures are (test/fixtures/pbr, a copy pinned to a paperboat commit
// by its PIN), and a double's IEEE 754 bits as the fixtures write them (16 lower-case hex digits).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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
