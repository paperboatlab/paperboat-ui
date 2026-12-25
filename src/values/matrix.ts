// A matrix written as text, MATLAB's way ("1 2; 3 4"): parsed into its rows, its shape or why it isn't one, a live
// value turned into that text, and the few numbers a caption's hover shows. Used by a block's matrix params
// (canvas/bindings.ts, Compact.tsx) and a variables row (variables.ts).
import { formatNumber, minus } from "./format.ts";

/** A live matrix value as a text param sees it: JSON arrays become MATLAB-style rows. */
export function matrixLiteral(value: unknown): string {
  if (Array.isArray(value)) {
    if (value.some((row) => Array.isArray(row)))
      return (value as unknown[][]).map((row) => (Array.isArray(row) ? row.join(" ") : String(row))).join("; ");
    return (value as unknown[]).join(" ");
  }
  if (typeof value !== "string") return String(value ?? "");
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return matrixLiteral(parsed);
  } catch {
    // Already a literal matrix, a descriptor, or plain text.
  }
  return value;
}

const NUMBER_TOKEN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** Parse MATLAB-style matrix text ("1 2; 3 4", newlines, commas, brackets) into finite numeric rows. */
export function parseMatrixCells(text: string): { rows: number; cols: number; cells: number[][] } | { error: string } {
  let s = text.trim();
  if (!s || s === "[]") return { rows: 0, cols: 0, cells: [] };
  if (s.startsWith("[")) {
    let depth = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "[") depth++;
      else if (s[i] === "]") {
        depth--;
        if (depth === 0) {
          if (i + 1 !== s.length) return { error: `unexpected "${s.slice(i + 1).trim()}" after "]"` };
          s = s.slice(1, -1).trim();
          break;
        }
      }
    }
    if (depth !== 0) return { error: 'unclosed "["' };
  }
  if (!s) return { rows: 0, cols: 0, cells: [] };
  const rowStrings: string[] = [];
  if (s.startsWith("[")) {
    let i = 0;
    while (i < s.length) {
      if (" \t\r\n,;".includes(s[i])) {
        i++;
        continue;
      }
      if (s[i] !== "[") return { error: `expected "[" to start a row, got "${s[i]}"` };
      const close = s.indexOf("]", i + 1);
      if (close < 0) return { error: 'unclosed "["' };
      const inner = s.slice(i + 1, close);
      if (inner.includes("[")) return { error: 'unexpected "[" inside row' };
      rowStrings.push(inner);
      i = close + 1;
    }
  } else {
    if (s.includes("[") || s.includes("]")) return { error: 'unexpected "[" or "]"' };
    rowStrings.push(...s.split(/[;\r\n]+/));
  }
  let cols = 0;
  const cells: number[][] = [];
  for (const raw of rowStrings) {
    const tokens = raw.replaceAll(",", " ").trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const row: number[] = [];
    for (const tok of tokens) {
      const n = Number(tok);
      if (!NUMBER_TOKEN.test(tok) || !Number.isFinite(n)) return { error: `"${tok}" is not a finite number` };
      row.push(n);
    }
    if (cells.length === 0) cols = row.length;
    else if (row.length !== cols)
      return { error: `row ${cells.length + 1} has ${row.length} columns, expected ${cols}` };
    cells.push(row);
  }
  return { rows: cells.length, cols, cells };
}

/** A param that is a matrix of more than one number (rows typed, or arrays), as its rows; else undefined. A caption
 *  shows such a param by its shape, `[4×4]`, and its values on hover (`matrixPeek`): never as one long line. */
export function matrixOf(value: unknown): number[][] | undefined {
  if (typeof value !== "string" && !Array.isArray(value)) return undefined;
  const m = parseMatrixCells(matrixLiteral(value));
  return "error" in m || m.rows * m.cols < 2 ? undefined : m.cells;
}

/** The most rows and columns a matrix's hover shows. */
export const PEEK_MAX = 8;
const short = (n: number) => {
  const a = Math.abs(n),
    far = a >= 1e5 || (a > 0 && a < 1e-3);
  return far ? minus(n.toExponential(1).replace("e+", "e")) : formatNumber(n);
};
/** A matrix's values as its hover shows them: up to `PEEK_MAX` rows and columns, past that the first ones and an
 *  ellipsis row (⋮) and column (…); each number short (4 significant digits; past 1e5 or under 1e-3, 1.2e6). */
export function matrixPeek(cells: number[][], max = PEEK_MAX): string[][] {
  const cut = <X>(xs: X[], more: X) => (xs.length > max ? [...xs.slice(0, max - 1), more] : xs);
  const cols = cells[0]?.length ?? 0;
  const rows = cells.map((r) => cut(r.map(short), "…"));
  return cut(rows, cut(Array(cols).fill("⋮"), "⋱"));
}

/** Parse MATLAB-style matrix text ("1 2; 3 4", newlines, commas, brackets) and report its shape or error. */
export function parseMatrix(text: string): { rows: number; cols: number } | { error: string } {
  const parsed = parseMatrixCells(text);
  return "error" in parsed ? parsed : { rows: parsed.rows, cols: parsed.cols };
}
