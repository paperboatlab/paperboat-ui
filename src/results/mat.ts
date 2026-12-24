// MAT out, never the format (Results format, "Import and export"): Export › MAT writes a MATLAB v7 file (level 5, each
// variable compressed), each signal a struct of `time`, `values` and `unit`, the parameters one struct, for MATLAB,
// Simulink's From Workspace, SciPy and MAT.jl. The way in, a dsres file, is dsres.ts. No DOM: it runs in Node.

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
