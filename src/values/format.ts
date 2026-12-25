// Numbers and sizes as every app writes them (paperboat-ui#166): a true minus (U+2212) wherever a number is read, never
// where one is typed (a field keeps the hyphen-minus it parses); short numbers; byte sizes in decimal SI steps, as
// the Launcher and the system's file managers show them.

/** The true minus sign, U+2212. */
export const MINUS = "−";

/** `text` with each number's minus as the true one: a sign ("-1.5", "x -2", "[-1, -2]") and an exponent's ("1e-3").
 *  Any other hyphen stays, so text that isn't a number reads as written ("2026-12-06", "pump-1"). For numbers shown,
 *  not typed. */
export const minus = (text: string) => text.replace(/(?<=^|[\s,;:=([])-(?=\.?\d)|(?<=\d[eE])-(?=\d)/g, MINUS);

/** A number to `digits` significant digits (4), its trailing zeros gone, with a true minus: 1234.5678 is "1235",
 *  -0.5 is "−0.5"; NaN and the infinities as "NaN", "∞", "−∞". */
export function formatNumber(v: number, digits = 4): string {
  if (Number.isNaN(v)) return "NaN";
  if (!Number.isFinite(v)) return v > 0 ? "∞" : `${MINUS}∞`;
  return minus(String(Number(v.toPrecision(digits))));
}

/** A number read off a block or an instrument: to four decimals, one under 1 to four significant digits, so a small one
 *  isn't "0" (0.00001234 is "0.00001234", 1.5e-9 "1.5e-9"). */
export const readNumber = (v: number) => String(+(Math.abs(v) < 1 ? v.toPrecision(4) : v.toFixed(4)));

const step = (x: number) => String(x < 10 ? Number(x.toFixed(1)) : Math.round(x));

/** A byte size in decimal SI steps (1 kB is 1000 B), one decimal under ten: "512 B", "1.5 kB", "310 MB", "1.2 GB";
 *  "–" for an unknown (negative) one. */
export function formatBytes(b: number): string {
  if (!(b >= 0)) return "–";
  if (b < 1e3) return `${Math.round(b)} B`;
  if (b < 1e6) return `${step(b / 1e3)} kB`;
  if (b < 1e9) return `${step(b / 1e6)} MB`;
  return `${step(b / 1e9)} GB`;
}
