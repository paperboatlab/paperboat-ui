// What a plate draws of a value it holds (`view.shows`: a constant's), and what its caption then still has to say: a
// number in up to six characters, a matrix's cells while they can be read, else its shape, a text in up to three
// lines, a switch on or off. Pure; PlateValue.tsx draws it.
import { minus } from "../values/format.ts";
import { matrixLiteral, parseMatrixCells } from "../values/matrix.ts";
import { isRef } from "./bindings.ts";
import { cutText, fitText, textWidth } from "./fit.ts";
import type { ParamDef, ParamValue } from "./types.ts";

export type PlateValue = {
  /** The value in full, as a caption or a screen reader says it. */
  text: string;
  /** The plate shows less than `text`: its caption says it. */
  short: boolean;
} & (
  | { kind: "text"; lines: string[]; size: number; font: "mono" | "sans" }
  /** `columns`: each column's right edge from the left bracket, in px. */
  | { kind: "matrix"; cells: string[][]; columns: number[]; size: number; w: number; h: number }
  /** A matrix too large for its cells: its shape, the cells on hover. */
  | { kind: "shape"; shape: string; rows: number[][] }
  | { kind: "switch"; on: boolean }
);

/** The px a value may take inside the plate, clear of the ports' dots. */
const ROOM = 54;
const LINES = 3;

/** A number in at most six characters: its decimals go first, then 1.2e9. */
export function shortNumber(v: number): string {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? "NaN" : v > 0 ? "∞" : "−∞";
  for (let digits = 6; digits > 0; digits--) {
    const s = minus(String(Number(v.toPrecision(digits)))).replace("e+", "e");
    if (s.length <= 6) return s;
  }
  return minus(v.toExponential(0)).replace("e+", "e");
}

const word = (text: string, whole: string): PlateValue => {
  const fit = fitText(text, ROOM, text.length > 5 ? 12.5 : 15);
  return { kind: "text", text: whole, short: fit.text !== whole, lines: [fit.text], size: fit.size, font: "mono" };
};

function textLines(value: string): PlateValue {
  const quoted = `“${value}”`;
  const lines = (size: number) => {
    const out: string[] = [""];
    for (const w of quoted.split(/\s+/)) {
      const next = out[out.length - 1] ? `${out[out.length - 1]} ${w}` : w;
      if (textWidth(next, size, "sans") <= ROOM || !out[out.length - 1]) out[out.length - 1] = next;
      else out.push(w);
    }
    return out;
  };
  const drawn = (size: number, all: string[], short: boolean): PlateValue => ({
    kind: "text",
    text: value,
    short,
    lines: all,
    size,
    font: "sans",
  });
  if (!/\s/.test(quoted) || textWidth(quoted, 12.5, "sans") <= ROOM) {
    const fit = fitText(quoted, ROOM, 12.5, "sans");
    return drawn(fit.size, [fit.text], fit.text !== quoted);
  }
  // the first size whose first lines hold every word whole, else the smallest
  const fits = (size: number) =>
    lines(size)
      .slice(0, LINES)
      .every((l) => textWidth(l, size, "sans") <= ROOM);
  const size = [11, 10.5, 10].find(fits) ?? 10;
  const all = lines(size);
  const first = all.slice(0, LINES).map((l) => cutText(l, ROOM, size, "sans"));
  if (all.length > LINES && !first[LINES - 1].endsWith("…"))
    first[LINES - 1] = cutText(`${first[LINES - 1].replace(/[,;:]$/, "")}…`, ROOM, size, "sans").replace(/…+$/, "…");
  return drawn(size, first, all.length > LINES || first.some((l, i) => l !== all[i]));
}

function matrixCells(value: ParamValue): PlateValue {
  const text = matrixLiteral(value);
  const m = parseMatrixCells(text);
  if ("error" in m || !m.cells.length) return word(cutText(text || "[ ]", ROOM, 12.5), text);
  const cells = m.cells.map((row) => row.map((v) => minus(String(v))));
  const shape = `${m.rows}×${m.cols}`;
  const letters = Array.from({ length: m.cols }, (_, j) => Math.max(...cells.map((row) => row[j].length)));
  const at = (size: number, gap: number) => {
    let x = 0;
    const columns = letters.map((n, j) => (x += (j ? gap : 0) + n * size * 0.6));
    return { size, columns, w: x + 8, h: Math.max(20, m.rows * (size + 1.5) + 4) };
  };
  const fit = [at(12.5, 6), at(11, 5), at(11, 3)].find((f) => f.w <= 53 && f.h <= 44);
  if (!fit) return { kind: "shape", text: `[${shape}]`, short: false, shape, rows: m.cells };
  return { kind: "matrix", text: `[${text}]`, short: false, cells, ...fit };
}

/** What a plate draws for the param `def` at `value` (its default while unset). */
export function plateValue(def: ParamDef, value: ParamValue | undefined): PlateValue {
  const v = value ?? def.default;
  if (isRef(v)) {
    const name = "var" in v ? v.var : `ƒ ${v.expr}`;
    return word(name, name);
  }
  if (def.type === "boolean") {
    const on = v === true || (typeof v === "number" && v !== 0);
    return { kind: "switch", on, text: on ? "on" : "off", short: true };
  }
  if (def.type === "matrix") return matrixCells(v);
  if (def.type === "number") {
    const n = Number(v);
    return word(shortNumber(n), minus(String(n)));
  }
  return textLines(String(v));
}
