// Import › MAT (Results format, "Import and export"): a `dsres` results file as OpenModelica and Dymola write it
// (MATLAB v4: `Aclass`, `name`, `description`, `dataInfo`, `data_1`, `data_2`), transposed or not, in doubles or
// singles; `dsresResults` makes it a `.pbr`. It writes a file, so it is the Node library's: a page sends its MAT file
// to the pbr service. No DOM: it runs in Node.
import { PbrError } from "../pbr/error.ts";
import { memoryStore, type PbrStore, type PbrWritten } from "../pbr/write.ts";
import { ResultsWriter } from "./resultsWrite.ts";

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
