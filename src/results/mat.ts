// MAT, export and import only, never the format (Results format, "Import and export"): Export › MAT writes a MATLAB v7
// file (level 5, each variable compressed), each signal a struct of `time`, `values` and `unit`, the parameters one
// struct, for MATLAB, Simulink's From Workspace, SciPy and MAT.jl. Import › MAT reads a `dsres` results file as
// OpenModelica and Dymola write it (MATLAB v4: `Aclass`, `name`, `description`, `dataInfo`, `data_1`, `data_2`),
// transposed or not, in doubles or singles; `dsresResults` makes it a `.pbr`. No DOM: it runs in Node.
import { PbrError } from "../pbr/error.ts";
import type { PbrWritten } from "../pbr/write.ts";
import { memoryStore, type PbrStore } from "../pbr/write.ts";
import { ResultsWriter } from "./resultsWrite.ts";

// ---- Writing: MAT level 5 (MATLAB 7) ----

/** A MAT value: a matrix of doubles (a column, unless `dims` says), text, or a struct of named values. */
export type MatValue =
  | { kind: "double"; data: ArrayLike<number>; dims?: [number, number] }
  | { kind: "char"; text: string }
  | { kind: "struct"; fields: [string, MatValue][] };

const mi = { INT8: 1, UINT16: 4, INT32: 5, UINT32: 6, DOUBLE: 9, MATRIX: 14, COMPRESSED: 15 } as const;
const mx = { STRUCT: 2, CHAR: 4, DOUBLE: 6 } as const;

/** Bytes built up as MAT's elements: little-endian, each element's data padded to 8 bytes. */
class Out {
  #b = new Uint8Array(1024);
  n = 0;
  #room(k: number) {
    if (this.n + k <= this.#b.length) return;
    const b = new Uint8Array(Math.max(this.n + k, this.#b.length * 2));
    b.set(this.#b.subarray(0, this.n));
    this.#b = b;
  }
  bytes(a: Uint8Array) {
    this.#room(a.length);
    this.#b.set(a, this.n);
    this.n += a.length;
  }
  u32(...xs: number[]) {
    const a = new Uint8Array(4 * xs.length);
    const v = new DataView(a.buffer);
    xs.forEach((x, i) => v.setUint32(4 * i, x >>> 0, true));
    this.bytes(a);
  }
  /** An element: its tag, its data, its padding (a small element, 4 bytes or fewer, inside its tag). */
  element(type: number, data: Uint8Array) {
    if (data.length <= 4) {
      this.u32(type | (data.length << 16));
      const pad = new Uint8Array(4);
      pad.set(data);
      this.bytes(pad);
      return;
    }
    this.u32(type, data.length);
    this.bytes(data);
    if (data.length % 8) this.bytes(new Uint8Array(8 - (data.length % 8)));
  }
  done(): Uint8Array {
    return this.#b.slice(0, this.n);
  }
}

const int32s = (xs: number[]) => new Uint8Array(Int32Array.from(xs).buffer);
const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0x7f);

/** A miMATRIX element: its flags, dimensions, name and data. */
function matrix(name: string, v: MatValue): Uint8Array {
  const o = new Out();
  if (v.kind === "double") {
    const dims = v.dims ?? [v.data.length, 1];
    o.element(mi.UINT32, new Uint8Array(Uint32Array.from([mx.DOUBLE, 0]).buffer));
    o.element(mi.INT32, int32s(dims));
    o.element(mi.INT8, ascii(name));
    o.element(mi.DOUBLE, new Uint8Array(Float64Array.from(v.data).buffer));
  } else if (v.kind === "char") {
    const units = Uint16Array.from(v.text, (c) => c.charCodeAt(0));
    o.element(mi.UINT32, new Uint8Array(Uint32Array.from([mx.CHAR, 0]).buffer));
    o.element(mi.INT32, int32s([units.length ? 1 : 0, units.length]));
    o.element(mi.INT8, ascii(name));
    o.element(mi.UINT16, new Uint8Array(units.buffer));
  } else {
    const width = Math.max(1, ...v.fields.map(([f]) => f.length)) + 1;
    const names = new Uint8Array(width * v.fields.length);
    v.fields.forEach(([f], i) => names.set(ascii(f), i * width));
    o.element(mi.UINT32, new Uint8Array(Uint32Array.from([mx.STRUCT, 0]).buffer));
    o.element(mi.INT32, int32s([1, 1]));
    o.element(mi.INT8, ascii(name));
    o.element(mi.INT32, int32s([width]));
    o.element(mi.INT8, names);
    for (const [, f] of v.fields) o.bytes(matrix("", f));
  }
  const body = o.done();
  const out = new Out();
  out.u32(mi.MATRIX, body.length);
  out.bytes(body);
  return out.done();
}

/** zlib's deflate (RFC 1950), as MAT's compressed elements hold. */
async function zlib(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** A MATLAB v7 file of these variables, each compressed. Names must be MATLAB names (`matName` makes one). */
export async function writeMat(vars: readonly [string, MatValue][], created = new Date()): Promise<Uint8Array> {
  const out = new Out();
  const text = `MATLAB 5.0 MAT-file, Platform: paperboat, Created on: ${created.toUTCString()}`;
  const head = new Uint8Array(128).fill(0x20);
  head.set(ascii(text.slice(0, 116)));
  head.fill(0, 116, 124); // no subsystem data
  head.set([0x00, 0x01, 0x49, 0x4d], 124); // version 0x0100, "IM": little-endian
  out.bytes(head);
  for (const [name, v] of vars) {
    const z = await zlib(matrix(name, v));
    out.u32(mi.COMPRESSED, z.length);
    out.bytes(z);
  }
  return out.done();
}

/** A MATLAB name from any text, as MATLAB's `matlab.lang.makeValidName` makes one: whitespace dropped (the letter
 * after it capitalized), every other character not a letter, digit or _ an `_`, an `x` before a name that does not
 * start with a letter, at most 63 characters; `taken` keeps them apart (`_2`, `_3`…) and gets the name. */
export function matName(text: string, taken: Set<string>): string {
  let base = text
    .trim()
    .replace(/\s+(\S?)/g, (_, c: string) => c.toUpperCase())
    .replace(/[^A-Za-z0-9_]/g, "_");
  if (!/^[A-Za-z]/.test(base)) base = `x${base}`;
  base = base.slice(0, 63);
  let name = base;
  for (let k = 2; taken.has(name); k++) name = `${base.slice(0, 63 - String(k).length - 1)}_${k}`;
  taken.add(name);
  return name;
}

/** A signal to write: its id, unit and samples (the plot's, on its own time base). */
export type MatSignal = { id: string; unit?: string; t: ArrayLike<number>; v: ArrayLike<number> };
/** A parameter to write: a number, or text. */
export type MatParameter = { name: string; value: number | string };

/** Export › MAT: each signal a struct `{time, values, unit}` named by its id (`motor.w` → `motor_w`), and the
 * parameters a struct `parameters` of their values. */
export function resultsMat(
  signals: readonly MatSignal[],
  parameters: readonly MatParameter[] = [],
  created?: Date,
): Promise<Uint8Array> {
  const taken = new Set<string>(["parameters"]);
  const vars: [string, MatValue][] = signals.map((s) => [
    matName(s.id, taken),
    {
      kind: "struct",
      fields: [
        ["time", { kind: "double", data: s.t }],
        ["values", { kind: "double", data: s.v }],
        ["unit", { kind: "char", text: s.unit ?? "" }],
      ],
    },
  ]);
  if (parameters.length) {
    const names = new Set<string>();
    vars.push([
      "parameters",
      {
        kind: "struct",
        fields: parameters.map((p) => [
          matName(p.name, names),
          typeof p.value === "number" ? { kind: "double", data: [p.value] } : { kind: "char", text: p.value },
        ]),
      },
    ]);
  }
  return writeMat(vars, created);
}

// ---- Reading: MATLAB v4, a dsres file ----

/** A v4 matrix as read: its size and its values column by column (text as numbers, character codes). */
type V4 = { rows: number; cols: number; data: Float64Array };

/** A single as the shortest decimal that reads back as it (`0.1f` is 0.1, not 0.10000000149011612): what it meant. */
function single(x: number): number {
  if (!Number.isFinite(x) || x === 0) return x;
  for (let p = 1; p < 9; p++) {
    const y = Number(x.toPrecision(p));
    if (Math.fround(y) === x) return y;
  }
  return x;
}

function readV4(bytes: Uint8Array): Map<string, V4> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, V4>();
  let at = 0;
  while (at + 20 <= bytes.length) {
    // The header's type, MOPT: big-endian files say so in M (its first decimal digit) and read wrong little-endian.
    let little = true;
    let type = view.getInt32(at, true);
    if (type < 0 || type > 4052) {
      little = false;
      type = view.getInt32(at, false);
    }
    const [rows, cols, imag, namelen] = [4, 8, 12, 16].map((k) => view.getInt32(at + k, little));
    const p = Math.floor(type / 10) % 10;
    if (Math.floor(type / 100) % 10 !== 0 || p > 5 || type % 10 > 1 || rows < 0 || cols < 0 || namelen < 1)
      throw new PbrError("import", `not a MATLAB v4 file at byte ${at}`);
    at += 20;
    const name = new TextDecoder().decode(bytes.subarray(at, at + namelen - 1));
    at += namelen;
    const size = [8, 4, 4, 2, 2, 1][p];
    const n = rows * cols;
    if (at + n * size * (imag ? 2 : 1) > bytes.length) throw new PbrError("import", `${name} is cut short`);
    const data = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const k = at + i * size;
      data[i] =
        p === 0
          ? view.getFloat64(k, little)
          : p === 1
            ? single(view.getFloat32(k, little))
            : p === 2
              ? view.getInt32(k, little)
              : p === 3
                ? view.getInt16(k, little)
                : p === 4
                  ? view.getUint16(k, little)
                  : view.getUint8(k);
    }
    at += n * size * (imag ? 2 : 1);
    out.set(name, { rows, cols, data });
  }
  return out;
}

/** One variable of a dsres file: its name, description and unit, and where its values are. */
export type DsresVariable = {
  name: string;
  description: string;
  unit: string;
  /** The display unit after a `|` in the brackets (`[rad/s|rpm]`), or empty. */
  displayUnit: string;
  /** 0 the time itself, 1 `data_1` (constant: parameters), 2 `data_2` (over time). */
  matrix: 0 | 1 | 2;
  /** Its column in that matrix, 0-based; `sign` -1 when it is stored negated (an alias of `-x`). */
  column: number;
  sign: 1 | -1;
};

/** A dsres file as read: its variables, and each data matrix by column (time first). */
export type Dsres = {
  variables: DsresVariable[];
  /** `data_1`: each column's values at the start and the end. */
  data1: Float64Array[];
  /** `data_2`: the time column first, then each column over time. */
  data2: Float64Array[];
};

/** The texts of a v4 char matrix, one per variable, `transposed` (binTrans: each text a column). */
function texts(m: V4 | undefined, transposed: boolean): string[] {
  if (!m) return [];
  const [count, len] = transposed ? [m.cols, m.rows] : [m.rows, m.cols];
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    let s = "";
    for (let k = 0; k < len; k++) {
      const c = m.data[transposed ? i * m.rows + k : k * m.rows + i];
      if (c) s += String.fromCharCode(c);
    }
    out.push(s.trimEnd());
  }
  return out;
}

/** A data matrix as columns (variables), `transposed` or not. */
function columns(m: V4 | undefined, transposed: boolean): Float64Array[] {
  if (!m) return [];
  const [vars, times] = transposed ? [m.rows, m.cols] : [m.cols, m.rows];
  return Array.from({ length: vars }, (_, j) =>
    Float64Array.from({ length: times }, (_, k) => m.data[transposed ? k * m.rows + j : j * m.rows + k]),
  );
}

/** A description's unit, in brackets at its end (`Speed [rad/s]`, `[V|mV]`: the unit before the display unit). */
export function unitOf(description: string): { text: string; unit: string; displayUnit: string } {
  const m = /^(.*?)\s*\[([^\]|]*)(?:\|([^\]]*))?\]\s*$/.exec(description);
  return m
    ? { text: m[1], unit: m[2].trim(), displayUnit: (m[3] ?? "").trim() }
    : { text: description, unit: "", displayUnit: "" };
}

/** A dsres results file (OpenModelica's `_res.mat`, Dymola's `dsres.mat`) as read. */
export function readDsres(bytes: Uint8Array): Dsres {
  const m = readV4(bytes);
  const aclass = texts(m.get("Aclass"), false);
  if (aclass[0] !== "Atrajectory") throw new PbrError("import", "not a dsres results file (no Atrajectory in Aclass)");
  const transposed = aclass[3] === "binTrans";
  const names = texts(m.get("name"), transposed);
  const descriptions = texts(m.get("description"), transposed);
  const info = m.get("dataInfo");
  if (!info) throw new PbrError("import", "a dsres file without dataInfo");
  const at = (i: number, k: number) => info.data[transposed ? i * info.rows + k : k * info.rows + i];
  const variables = names.map((name, i): DsresVariable => {
    const matrix = at(i, 0);
    const index = at(i, 1);
    const { text, unit, displayUnit } = unitOf(descriptions[i] ?? "");
    return {
      name,
      description: text,
      unit,
      displayUnit,
      // Dymola and OpenModelica mark the time 0 (the abscissa); a variable of matrix 0 is the time too.
      matrix: matrix === 1 ? 1 : matrix === 2 ? 2 : 0,
      column: Math.abs(index) - 1,
      sign: index < 0 ? -1 : 1,
    };
  });
  return { variables, data1: columns(m.get("data_1"), transposed), data2: columns(m.get("data_2"), transposed) };
}

/** Import › MAT: a dsres file as a `.pbr`: each variable over time a signal of one `variable` table (its unit and
 * description from the file), each constant one (parameters) a row of parameters.csv. `title` names the run, `app` the
 * app that imported it. */
export async function dsresResults(
  bytes: Uint8Array,
  opts: { title?: string; app?: string; created?: Date; store?: PbrStore } = {},
): Promise<PbrWritten> {
  const d = readDsres(bytes);
  const time = d.data2[0] ?? new Float64Array();
  const seen = new Set<string>();
  const signals = d.variables.filter((v) => {
    if (v.matrix !== 2 || v.name === "time" || seen.has(v.name)) return false;
    seen.add(v.name);
    return true;
  });
  const parameters = d.variables.filter((v) => v.matrix === 1 && !seen.has(v.name) && (seen.add(v.name), true));
  const w = new ResultsWriter({
    store: opts.store ?? memoryStore(),
    manifest: {
      created: opts.created ?? new Date(),
      ...(opts.title ? { title: opts.title } : {}),
      ...(opts.app ? { origin: { app: opts.app } } : {}),
      results: {
        run: { status: "finished", ...(time.length ? { start: time[0], stop: time[time.length - 1] } : {}) },
        table: [{ id: "main", kind: "variable" }],
        signal: signals.map((v) => ({
          id: v.name,
          table: "main",
          ...(v.unit ? { unit: v.unit } : {}),
          ...(v.displayUnit && v.displayUnit !== v.unit ? { display_unit: v.displayUnit } : {}),
          ...(v.description ? { description: v.description } : {}),
        })),
      },
    },
  });
  const table = await w.table("main", ["t", ...signals.map((v) => v.name)]);
  const cols = signals.map((v) => d.data2[v.column]);
  for (let k = 0; k < time.length; k++)
    await table.row([time[k], ...signals.map((v, j) => (cols[j] ? v.sign * cols[j][k] : null))]);
  for (const v of parameters) {
    const col = d.data1[v.column];
    await w.parameter({
      kind: "parameter",
      name: v.name,
      value: col ? v.sign * col[0] : null,
      type: "f64",
      unit: v.unit || null,
      description: v.description || null,
    });
  }
  return w.finish();
}
