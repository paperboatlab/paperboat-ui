// Export › Results and Export › MAT. A subset of the motor step (test/fixtures/motorStep.ts) keeps only the tables and
// signals shown, and with a range only its rows and events, every other part and key as it was. A MAT file reads back
// in SciPy (`scipy.io.loadmat`) to the same structs: in CI always (it installs SciPy), here when SciPy is installed
// (`PYTHON` names the Python to use).
import "../ownFolders.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { inflateSync } from "node:zlib";
import { memoryStore } from "../../src/pbr/write.ts";
import { matName, resultsMat } from "../../src/results/mat.ts";
import { resultsSubset } from "../../src/results/resultsExport.ts";
import { readResults } from "../../src/results/resultsRead.ts";
import { motorStep } from "../fixtures/motorStep.ts";

const zipOf = async (w: { zip(): ReadableStream<Uint8Array> }) =>
  new Uint8Array(await new Response(w.zip()).arrayBuffer());

test("Export › Results, all: only the tables and signals not shown are left out", async () => {
  const run = await motorStep();
  const store = memoryStore();
  const w = await resultsSubset(run, { signals: ["motor.w", "ctrl.u"], store });
  const r = await readResults(await zipOf(w));
  assert.deepEqual(
    r.tables.map((t) => t.id),
    ["main", "ctrl"],
  );
  assert.deepEqual(
    r.signals.map((s) => s.id),
    ["motor.w", "ctrl.u"],
  );
  assert.equal(r.pbr.part("tables/modes.csv"), undefined);
  assert.deepEqual(r.unknown, []);
  // The kept table loses the dropped signals' columns; the table nothing was dropped from is copied byte for byte.
  assert.deepEqual(
    r.columns("main").map((c) => c.id),
    ["t", "motor.w"],
  );
  assert.deepEqual(await r.pbr.bytes("tables/ctrl.csv"), await run.pbr.bytes("tables/ctrl.csv"));
  assert.deepEqual(await r.pbr.bytes("events.csv"), await run.pbr.bytes("events.csv"));
  const [a, b] = [await run.readTable("main"), await r.readTable("main")];
  assert.deepEqual(b["motor.w"], a["motor.w"]);
  assert.equal(r.table("main")?.rows, run.table("main")?.rows);
  // The views keep only the signals kept; the title, origin and run stay.
  assert.deepEqual(
    r.views.map((v) => v.signals),
    [
      ["motor.w", "ctrl.u"],
      ["motor.w", "ctrl.u"],
    ],
  );
  assert.equal(r.manifest.title, run.manifest.title);
  assert.deepEqual(r.manifest.origin, run.manifest.origin);
  assert.deepEqual(
    { ...((r.manifest.results as Record<string, object> | undefined)?.run ?? {}) },
    {
      status: "finished",
      start: 0,
      stop: 5,
    },
  );
});

test("Export › Results, the visible range: its rows, a changes table's value at its start, its events", async () => {
  const run = await motorStep();
  const w = await resultsSubset(run, { signals: ["motor.i", "mode"], range: [0.5, 2] });
  const r = await readResults(await zipOf(w));
  assert.deepEqual(
    r.signals.map((s) => s.id),
    ["motor.i", "mode"],
  );
  const main = await r.readTable("main");
  const t = [...(main.t.values as Float64Array)];
  assert.ok(t[0] >= 0.5 && t[t.length - 1] <= 2);
  assert.equal(t.filter((x) => x === 1).length, 2, "the event's two rows at 1 s");
  assert.equal(r.table("main")?.rows, t.length);
  const modes = [];
  for await (const row of r.rows("modes")) modes.push(row);
  assert.deepEqual(modes, [
    [0.3, 2n],
    [1, 3n],
  ]);
  assert.deepEqual(
    (await r.events()).map((e) => e.name),
    ["load on"],
  );
  const results = r.manifest.results as Record<string, Record<string, unknown>>;
  assert.equal(results.run.start, 0.5);
  assert.equal(results.run.stop, 2);
  // The first view showed motor.w and ctrl.u too: it keeps motor.i; the second showed neither kept signal, so it goes.
  assert.deepEqual(
    r.views.map((v) => v.signals),
    [["motor.i"]],
  );
});

/** A MAT file's variables, read the simple way: each element's type, name, and its struct fields' names. */
function matVariables(bytes: Uint8Array) {
  assert.match(new TextDecoder().decode(bytes.subarray(0, 116)), /^MATLAB 5\.0 MAT-file/);
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  assert.equal(view.getUint16(126, true), 0x4d49); // "IM": little-endian
  const out: { name: string; class: number }[] = [];
  for (let at = 128; at < bytes.length; ) {
    assert.equal(view.getUint32(at, true), 15, "each variable compressed (v7)");
    const n = view.getUint32(at + 4, true);
    const m = inflateSync(bytes.subarray(at + 8, at + 8 + n));
    const v = new DataView(m.buffer, m.byteOffset, m.byteLength);
    assert.equal(v.getUint32(0, true), 14); // miMATRIX
    const cls = v.getUint32(16, true) & 0xff;
    const dimsBytes = v.getUint32(28, true);
    const nameAt = 32 + dimsBytes + (dimsBytes % 8 ? 8 - (dimsBytes % 8) : 0);
    const small = v.getUint16(nameAt + 2, true);
    const name = small
      ? new TextDecoder().decode(m.subarray(nameAt + 4, nameAt + 4 + small))
      : new TextDecoder().decode(m.subarray(nameAt + 8, nameAt + 8 + v.getUint32(nameAt + 4, true)));
    out.push({ name, class: cls });
    at += 8 + n; // a compressed element is not padded (as MATLAB writes it)
  }
  return out;
}

const signals = [
  { id: "motor.w", unit: "rad/s", t: [0, 0.5, 1, 1], v: [-0, Number.NaN, 2.5, Infinity] },
  { id: "ctrl.u", unit: "V", t: [0, 1], v: [12, 7] },
  { id: "1st", t: [0], v: [1] },
  { id: "motor_w", t: [], v: [] },
];
const parameters = [
  { name: "motor.J", value: 0.0125 },
  { name: "solver", value: "rk45" },
];

test("Export › MAT: v7, each signal a struct, its name a MATLAB name", async () => {
  const bytes = await resultsMat(signals, parameters, new Date("2026-12-09T12:00:00Z"));
  assert.deepEqual(matVariables(bytes), [
    { name: "motor_w", class: 2 },
    { name: "ctrl_u", class: 2 },
    { name: "x1st", class: 2 },
    { name: "motor_w_2", class: 2 },
    { name: "parameters", class: 2 },
  ]);
  const taken = new Set<string>();
  assert.equal(matName("a".repeat(80), taken).length, 63);
  assert.equal(matName("", taken), "x");
  assert.equal(matName("é ü", taken), "x__");
});

function python(): string | undefined {
  for (const py of [process.env.PYTHON, "python3", "python"].filter((p): p is string => !!p))
    if (spawnSync(py, ["-c", "import scipy.io"]).status === 0) return py;
  return undefined;
}
const PY = python();

test("Export › MAT reads back in SciPy", { skip: !PY && !process.env.CI && "SciPy is not installed" }, async () => {
  assert.ok(PY, "CI installs SciPy");
  const dir = mkdtempSync(join(tmpdir(), "pbr-mat-"));
  try {
    const file = join(dir, "run.mat");
    writeFileSync(file, await resultsMat(signals, parameters));
    const script = `
import json, sys, math
import scipy.io
m = scipy.io.loadmat(sys.argv[1], squeeze_me=True, struct_as_record=False)
def num(x):
    x = float(x)
    if math.isnan(x): return "NaN"
    if math.isinf(x): return "Inf" if x > 0 else "-Inf"
    if x == 0 and math.copysign(1, x) < 0: return "-0"
    return x
def arr(a):
    import numpy
    return [num(v) for v in numpy.atleast_1d(a)]
def text(x):
    # an empty char matrix ('' in MATLAB, 0 by 0) reads back as an empty array
    return x if isinstance(x, str) else "".join(str(c) for c in x.ravel())
out = {}
for k, v in m.items():
    if k.startswith("__"): continue
    if k == "parameters":
        out[k] = {f: (getattr(v, f) if isinstance(getattr(v, f), str) else num(getattr(v, f))) for f in v._fieldnames}
    else:
        out[k] = {"fields": list(v._fieldnames), "time": arr(v.time), "values": arr(v.values), "unit": text(v.unit)}
print(json.dumps(out))
`;
    const r = spawnSync(PY as string, ["-I", "-c", script, file], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), {
      motor_w: {
        fields: ["time", "values", "unit"],
        time: [0, 0.5, 1, 1],
        values: ["-0", "NaN", 2.5, "Inf"],
        unit: "rad/s",
      },
      ctrl_u: { fields: ["time", "values", "unit"], time: [0, 1], values: [12, 7], unit: "V" },
      x1st: { fields: ["time", "values", "unit"], time: [0], values: [1], unit: "" },
      motor_w_2: { fields: ["time", "values", "unit"], time: [], values: [], unit: "" },
      parameters: { motor_J: 0.0125, solver: "rk45" },
    });
  } finally {
    rmSync(dir, { recursive: true });
  }
});
