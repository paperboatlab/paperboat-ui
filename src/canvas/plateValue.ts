// What a plate draws of a value it holds (`view.shows`: a constant's), and what its caption then still has to say: a
// number in up to six characters, a matrix's cells while they can be read, else its shape, a text in up to three
// lines, a switch on or off. Pure; PlateValue.tsx draws it.
import { isPicture, readout } from "../plot/readout.ts";
import { formatNumber, minus } from "../values/format.ts";
import { matrixLiteral, parseMatrixCells } from "../values/matrix.ts";
import { isRef } from "./bindings.ts";
import { cutText, fitText, textWidth } from "./fit.ts";
import { CELL } from "./icon.ts";
import type { Side } from "./ports.ts";
import type { ParamDef, ParamValue } from "./types.ts";

export type PlateValue = {
  /** The value in full, as a caption or a screen reader says it. */
  text: string;
  /** The plate shows less than `text`: its caption says it. */
  short: boolean;
  /** The middle of the drawing: the plate's, or as far from it as a side with a port needs. */
  x: number;
  y: number;
} & (
  | { kind: "text"; lines: string[]; size: number; font: "mono" | "sans" }
  /** `columns`: each column's right edge from the left bracket, in px. */
  | { kind: "matrix"; cells: string[][]; columns: number[]; size: number; w: number; h: number }
  /** A matrix too large for its cells: its shape, the cells on hover. */
  | { kind: "shape"; shape: string; rows: number[][] }
  | { kind: "switch"; on: boolean }
);

/** What a value leaves free at a side of the plate, in px: more where a port's dot stands. */
const FREE = { plain: 2.5, port: 9.5 };
const LINES = 3;

/** The part of the plate a value may take: all of it but `FREE`, with ports on `sides`. */
type Room = { w: number; h: number; at: (w: number, h: number) => { x: number; y: number } };
function roomOf(sides: readonly Side[]): Room {
  const free = (side: Side) => (sides.includes(side) ? FREE.port : FREE.plain);
  const [l, r, t, b] = [free("left"), free("right"), free("top"), free("bottom")];
  const middle = (size: number, from: number, to: number, own: number) =>
    Math.min(Math.max(size / 2, from + own / 2), size - to - own / 2);
  return {
    w: CELL.w - l - r,
    h: CELL.h - t - b,
    at: (w, h) => ({ x: middle(CELL.w, l, r, w), y: middle(CELL.h, t, b, h) }),
  };
}

/** A number in at most six characters: its decimals go first, then 1.2e9. */
export function shortNumber(v: number): string {
  for (let digits = 6; digits > 0; digits--) {
    const s = formatNumber(v, digits).replace("e+", "e");
    if (s.length <= 6) return s;
  }
  return minus(v.toExponential(0)).replace("e+", "e");
}

/**
 * A block's latest value as a word on its plate (`{live}` in its icon): a number in six characters, a list, a matrix or
 * points by their size, a text whole, "–" before there is one.
 */
export function plateReading(live: unknown): string {
  if (typeof live === "number") return shortNumber(live);
  if (typeof live === "boolean") return live ? "on" : "off";
  if (isPicture(live)) return "image";
  const { dims, type, values } = readout(live);
  if (!dims) return values;
  const size = type === "vector" ? `${dims}×1` : type === "points" ? `${dims} pts` : dims.replaceAll(" ", "");
  return size.length > 6 ? type! : size;
}

const words = (
  text: string,
  short: boolean,
  lines: string[],
  size: number,
  font: "mono" | "sans",
  room: Room,
): PlateValue => ({
  kind: "text",
  text,
  short,
  lines,
  size,
  font,
  ...room.at(Math.max(...lines.map((l) => textWidth(l, size, font))), lines.length * (size + 2)),
});

const word = (text: string, whole: string, room: Room): PlateValue => {
  const fit = fitText(text, room.w, text.length > 5 ? 12.5 : 15);
  return words(whole, fit.text !== whole, [fit.text], fit.size, "mono", room);
};

function textLines(value: string, room: Room): PlateValue {
  const quoted = `“${value}”`;
  const wide = (text: string, size: number) => textWidth(text, size, "sans");
  if (!/\s/.test(quoted) || wide(quoted, 12.5) <= room.w) {
    const fit = fitText(quoted, room.w, 12.5, "sans");
    return words(value, fit.text !== quoted, [fit.text], fit.size, "sans", room);
  }
  const lines = (size: number) => {
    const out: string[] = [""];
    for (const w of quoted.split(/\s+/)) {
      const next = out[out.length - 1] ? `${out[out.length - 1]} ${w}` : w;
      if (wide(next, size) <= room.w || !out[out.length - 1]) out[out.length - 1] = next;
      else out.push(w);
    }
    return out;
  };
  // the first size whose first lines hold every word whole, else the smallest
  const fits = (size: number) =>
    lines(size)
      .slice(0, LINES)
      .every((l) => wide(l, size) <= room.w);
  const size = [11, 10.5, 10].find(fits) ?? 10;
  const all = lines(size);
  const cut = (l: string) => cutText(l, room.w, size, "sans");
  const first = all.slice(0, LINES).map(cut);
  if (all.length > LINES && !first[LINES - 1].endsWith("…"))
    first[LINES - 1] = cut(`${first[LINES - 1].replace(/[,;:]$/, "")}…`).replace(/…+$/, "…");
  return words(value, all.length > LINES || first.some((l, i) => l !== all[i]), first, size, "sans", room);
}

function matrixCells(value: ParamValue, room: Room): PlateValue {
  const text = matrixLiteral(value);
  const m = parseMatrixCells(text);
  if ("error" in m || !m.cells.length) return word(cutText(text || "[ ]", room.w, 12.5), text, room);
  const cells = m.cells.map((row) => row.map((v) => minus(String(v))));
  const shape = `${m.rows}×${m.cols}`;
  const letters = Array.from({ length: m.cols }, (_, j) => Math.max(...cells.map((row) => row[j].length)));
  const at = (size: number, gap: number) => {
    let x = 0;
    const columns = letters.map((n, j) => (x += (j ? gap : 0) + n * size * 0.6));
    return { size, columns, w: x + 8, h: Math.max(20, m.rows * (size + 1.5) + 4) };
  };
  const fit = [at(12.5, 6), at(11, 5), at(11, 2.5)].find((f) => f.w <= room.w && f.h <= room.h);
  if (!fit)
    return { kind: "shape", text: `[${shape}]`, short: false, shape, rows: m.cells, ...room.at(SHAPE.w, SHAPE.h) };
  return { kind: "matrix", text: `[${text}]`, short: false, cells, ...fit, ...room.at(fit.w, fit.h) };
}
/** The brackets round a shape, in px. */
export const SHAPE = { w: 44, h: 26 };

/** What a plate with ports on `sides` draws for the param `def` at `value` (its default while unset). */
export function plateValue(def: ParamDef, value: ParamValue | undefined, sides: readonly Side[] = []): PlateValue {
  const room = roomOf(sides);
  const v = value ?? def.default;
  if (isRef(v)) {
    const name = "var" in v ? v.var : `ƒ ${v.expr}`;
    return word(name, name, room);
  }
  if (def.type === "boolean") {
    const on = v === true || (typeof v === "number" && v !== 0);
    return { kind: "switch", on, text: on ? "on" : "off", short: true, ...room.at(0, 0) };
  }
  if (def.type === "matrix") return matrixCells(v, room);
  if (def.type === "number") return word(shortNumber(Number(v)), minus(String(Number(v))), room);
  return textLines(String(v), room);
}
