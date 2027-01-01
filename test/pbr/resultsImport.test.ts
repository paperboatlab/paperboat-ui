// Import › MAT and Import › CSV: OpenModelica's and Dymola's dsres fixtures (test/fixtures/import, written by
// make_dsres.py in their layouts) import to the expected .pbr byte for byte; a CSV, -0, NaN and Inf in it, imports to
// the signals and cells it spells; Export › CSV spells -0, NaN and Inf as the format does and reads back the same.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { PbrError } from "../../src/pbr/error.ts";
import { memoryStore } from "../../src/pbr/write.ts";
import { csvHeader, signalsCsv } from "../../src/results/csv.ts";
import { csvResults } from "../../src/results/csvImport.ts";
import { dsresResults, readDsres, unitOf } from "../../src/results/dsres.ts";
import { readResults } from "../../src/results/resultsRead.ts";
import { sameAsExpected } from "./written.ts";

const IMPORT = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "import");
const created = new Date("2026-12-09T12:00:00Z");

for (const file of ["om_res.mat", "dymola_dsres.mat"]) {
  test(`Import › MAT: ${file} is the expected .pbr`, async () => {
    const store = memoryStore();
    const w = await dsresResults(readFileSync(join(IMPORT, file)), {
      title: "Motor",
      app: "simplicial",
      created,
      store,
    });
    await sameAsExpected(w, join(IMPORT, "expected", "motor"), store);
  });
}

test("a dsres file's variables: where each is, its unit, display unit and sign", () => {
  const d = readDsres(readFileSync(join(IMPORT, "dymola_dsres.mat")));
  const tau = d.variables.find((v) => v.name === "motor.tau");
  assert.deepEqual(tau, {
    name: "motor.tau",
    description: "Torque, the current negated",
    unit: "N.m",
    displayUnit: "",
    matrix: 2,
    column: 2,
    sign: -1,
  });
  assert.deepEqual(unitOf("Angular velocity [rad/s|rpm]"), {
    text: "Angular velocity",
    unit: "rad/s",
    displayUnit: "rpm",
  });
  assert.deepEqual(unitOf("Motor constant"), { text: "Motor constant", unit: "", displayUnit: "" });
  // Singles read as the decimal they meant.
  assert.equal(d.data1[1][0], 0.0125);
});

test("Import › MAT refuses a file that isn't a dsres", async () => {
  await assert.rejects(
    dsresResults(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20])),
    PbrError,
  );
  await assert.rejects(dsresResults(new TextEncoder().encode("MATLAB 5.0 MAT-file")), PbrError);
});

test("Import › CSV: the first column the time, units from the headers, -0, NaN and Inf kept, text and blanks", async () => {
  const csv = [
    "﻿t (s),motor.w (rad/s),i,note,i",
    "0,-0,1,start,",
    "0.5,NaN,2,,7",
    "1,Inf,-Inf,load on,8",
    "1,-inf,nan,,9",
    "",
  ].join("\r\n");
  const w = await csvResults(csv, { title: "Bench", units: { i: "A" }, created });
  const r = await readResults(new Uint8Array(await new Response(w.zip()).arrayBuffer()));
  assert.equal(r.manifest.title, "Bench");
  assert.deepEqual(
    r.signals.map((s) => [s.id, s.unit, s.type]),
    [
      ["motor.w", "rad/s", "f64"],
      ["i", "A", "f64"],
      ["note", undefined, "text"],
      ["i_2", "A", "f64"],
    ],
  );
  const rows = [];
  for await (const row of r.rows("main")) rows.push(row);
  assert.ok(Object.is(rows[0][1], -0));
  assert.ok(Number.isNaN(rows[1][1]));
  assert.equal(rows[2][1], Infinity);
  assert.equal(rows[2][2], -Infinity);
  assert.equal(rows[3][1], -Infinity);
  assert.ok(Number.isNaN(rows[3][2]));
  assert.deepEqual(
    rows.map((row) => [row[0], row[3], row[4]]),
    [
      [0, "start", null],
      [0.5, null, 7],
      [1, "load on", 8],
      [1, null, 9],
    ],
  );
  const store = (w.store as ReturnType<typeof memoryStore>).bytes("tables/main.csv");
  assert.equal(
    new TextDecoder().decode(store),
    "t,motor.w,i,note,i_2\n0,-0,1,start,\n0.5,NaN,2,,7\n1,Inf,-Inf,load on,8\n1,-Inf,NaN,,9\n",
  );
});

test("Import › CSV refuses a time that goes back, or isn't a number", async () => {
  await assert.rejects(csvResults("t,x\n1,0\n0,1\n"), /row 3: the time 0 comes before 1/);
  await assert.rejects(csvResults("t,x\nsoon,0\n"), /row 2: the time is not a number/);
  await assert.rejects(csvResults("t\n0\n"), PbrError);
});

test("Import › CSV: a matrix element's id holds no bracket, its name keeps them", async () => {
  const w = await csvResults('t (s),"R[1,1] (m)"\n0,1\n1,2\n', { created });
  const r = await readResults(new Uint8Array(await new Response(w.zip()).arrayBuffer()));
  assert.deepEqual(
    r.signals.map((s) => [s.id, s.name, s.unit]),
    [["R(1,1)", "R[1,1]", "m"]],
  );
  const t = await r.readTable("main");
  assert.deepEqual([...t.t.values], [0, 1]);
  assert.deepEqual([...(t["R(1,1)"].values as Float64Array)], [1, 2]);
  // a name that holds no bracket is its own id and gets no name
  const plain = await csvResults("t,x\n0,1\n", { created });
  const p = await readResults(new Uint8Array(await new Response(plain.zip()).arrayBuffer()));
  assert.deepEqual(
    p.signals.map((s) => [s.id, s.name]),
    [["x", undefined]],
  );
});

test("a header's unit", () => {
  assert.deepEqual(csvHeader("motor.w (rad/s)"), { name: "motor.w", unit: "rad/s" });
  assert.deepEqual(csvHeader("speed"), { name: "speed", unit: "" });
  assert.deepEqual(csvHeader(" f(x) (1) "), { name: "f(x)", unit: "1" });
  // square brackets too: after a space any unit, straight after the name one Paperboat knows
  for (const [cell, name, unit] of [
    ["level [cm]", "level", "cm"],
    ["load [ % ]", "load", "%"],
    ["R [Ω]", "R", "Ω"],
    ["T [°C]", "T", "°C"],
    ["x[1] [mm]", "x[1]", "mm"],
    ["motor.w[rad/s]", "motor.w", "rad/s"],
    ["level[m]", "level", "m"],
  ])
    assert.deepEqual(csvHeader(cell), { name, unit }, cell);
  for (const name of ["x[1]", "a[2,3]", "T [1]", "x[i]", "level[cm]", "[cm]", "q [m] n", "v []"])
    assert.deepEqual(csvHeader(name), { name, unit: "" }, name);
});

test("Export › CSV: one time base, an event's two rows, -0, NaN and Inf spelt as the format spells them", () => {
  const a = { label: "motor.w", unit: "rad/s", t: [0, 0.5, 1, 1, 1.5], v: [-0, Number.NaN, 2, 3, Infinity] };
  const b = { label: 'say, "u"', t: [0, 1, 2], v: [-Infinity, 1e-300, 5] };
  assert.equal(
    signalsCsv([a, b]),
    't (s),motor.w (rad/s),"say, ""u"""\n0,-0,-Inf\n0.5,NaN,\n1,2,1e-300\n1,3,\n1.5,Inf,\n2,,5\n',
  );
  // The visible range, both ends in; a time that is NaN is no row.
  assert.equal(
    signalsCsv([a, { label: "c", t: [Number.NaN, 0.5], v: [1, 2] }], 0.5, 1),
    "t (s),motor.w (rad/s),c\n0.5,NaN,2\n1,2,\n1,3,\n",
  );
});

test("Export › CSV reads back through Import › CSV to the same signals", async () => {
  const a = { label: "motor.w", unit: "rad/s", t: [0, 1, 1, 2], v: [-0, Number.NaN, 4, Infinity] };
  const w = await csvResults(signalsCsv([a]), { created });
  const r = await readResults(new Uint8Array(await new Response(w.zip()).arrayBuffer()));
  assert.equal(r.signals[0].unit, "rad/s");
  const t = await r.readTable("main");
  assert.deepEqual([...t.t.values], [0, 1, 1, 2]);
  const v = [...(t["motor.w"].values as Float64Array)];
  assert.ok(Object.is(v[0], -0) && Number.isNaN(v[1]) && v[2] === 4 && v[3] === Infinity);
});
