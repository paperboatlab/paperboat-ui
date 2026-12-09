// A double written exactly, as the Paperboat container spells it (paperboat docs/pbr/container.md 3.3): the shortest
// round-trip digits laid out as JavaScript lays them out, plus `-0`, `NaN`, `Inf` and `-Inf`, so every writer in every
// language gives the same bytes and every double reads back bit for bit. Held to conformance/numbers.csv.
import { PbrError } from "./error.ts";

/** The one spelling of a double: `0.1`, `1e-7`, `1e+21`, `-0`, `NaN` (every NaN), `Inf`, `-Inf`. */
export function formatDouble(x: number): string {
  if (x === 0) return Object.is(x, -0) ? "-0" : "0";
  if (Number.isNaN(x)) return "NaN";
  if (x === Infinity) return "Inf";
  if (x === -Infinity) return "-Inf";
  return String(x);
}

const DECIMAL = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
const SPECIAL = /^([+-]?)(nan|inf|infinity)$/i;

/** The double a cell spells, correctly rounded; also `nan`, `inf`, `infinity` in any case, a leading `+`, `E`, `.5`
 * and `5.`. Undefined for anything else (a space, a hex float, an underscore, an empty cell). */
export function readDouble(text: string): number | undefined {
  if (DECIMAL.test(text)) return Number(text);
  const m = SPECIAL.exec(text);
  if (!m) return undefined;
  if (m[2].toLowerCase() === "nan") return NaN;
  return m[1] === "-" ? -Infinity : Infinity;
}

/** As `readDouble`, but a spelling the spec refuses throws a `PbrError` naming it. */
export function parseDouble(text: string): number {
  const x = readDouble(text);
  if (x === undefined) throw new PbrError("number", `not a number: ${JSON.stringify(text)}`);
  return x;
}
