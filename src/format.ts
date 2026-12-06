// Numbers and sizes as every app writes them (paperboat-ui#166): a true minus (U+2212) wherever a number is read, never
// where one is typed (a field keeps the hyphen-minus it parses); short numbers; byte sizes in binary steps.

/** The true minus sign, U+2212. */
export const MINUS = "−";

/** `text` with every hyphen-minus as the true minus: "-1.5e-3" reads "−1.5e−3". For numbers shown, not typed. */
export const minus = (text: string) => text.replaceAll("-", MINUS);

/** A number to `digits` significant digits (4), its trailing zeros gone, with a true minus: 1234.5678 is "1235",
 *  -0.5 is "−0.5"; NaN and the infinities as "NaN", "∞", "−∞". */
export function formatNumber(v: number, digits = 4): string {
  if (Number.isNaN(v)) return "NaN";
  if (!Number.isFinite(v)) return v > 0 ? "∞" : `${MINUS}∞`;
  return minus(String(Number(v.toPrecision(digits))));
}

const step = (x: number) => String(x < 10 ? Number(x.toFixed(1)) : Math.round(x));

/** A byte size in binary steps, one decimal under ten: "512 B", "1.5 KB", "310 MB", "1.2 GB"; "–" for an unknown
 *  (negative) one. */
export function formatBytes(b: number): string {
  if (!(b >= 0)) return "–";
  if (b < 1024) return `${Math.round(b)} B`;
  if (b < 2 ** 20) return `${step(b / 1024)} KB`;
  if (b < 2 ** 30) return `${step(b / 2 ** 20)} MB`;
  return `${step(b / 2 ** 30)} GB`;
}
