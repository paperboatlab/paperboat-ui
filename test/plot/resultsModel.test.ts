// ResultsPlot's pure half (src/plot/resultsplot/model.ts and units.ts) on the motor step fixture: display units, the
// axes or lanes per unit, a `[[results.view]]` read in and written out, compare (dashes, a difference, bit-identical
// by the hashes), the signal picker's tree, and the x–y and fft data.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  axesOf,
  axisUnits,
  bitIdentical,
  difference,
  displayUnitsOf,
  drawnOf,
  fftData,
  firstSignals,
  MAX_AXES,
  pickerRows,
  scaleExtent,
  shownAt,
  viewFrom,
  viewTable,
  xyData,
  xyPairs,
} from "../../src/plot/resultsplot/model.ts";
import { loadTraces, valueAt } from "../../src/plot/resultsplot/traces.ts";
import { LiveResults } from "../../src/results/resultsLive.ts";
import { conversion, convert, displayChoices, shownUnit } from "../../src/plot/resultsplot/units.ts";
import { motorStep } from "../fixtures/motorStep.ts";

const near = (a: number | null, b: number, eps = 1e-9) =>
  assert.ok(a !== null && Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

test("display units: a scale and an offset each way, the unit's own first, an unknown one shown as written", () => {
  near(convert(100, conversion("rad/s", "rpm")!), (100 * 60) / (2 * Math.PI));
  near(convert(300, conversion("K", "degC")!), 26.85);
  assert.deepEqual(conversion("V", "V"), { scale: 1, offset: 0 });
  assert.deepEqual(conversion("V", undefined), { scale: 1, offset: 0 });
  assert.equal(conversion("V", "rpm"), null);
  assert.deepEqual(displayChoices("rad/s"), ["rad/s", "rpm", "deg/s", "Hz"]);
  assert.deepEqual(displayChoices("furlong"), ["furlong"]);
  assert.equal(shownUnit("rad/s", "rpm"), "rpm");
  assert.equal(shownUnit("rad/s", "V"), "rad/s");
  assert.equal(shownUnit("rad/s", undefined), "rad/s");
});

test("axes: the first unit on the left, each other on the right; a lane each when asked or past MAX_AXES", () => {
  assert.deepEqual(axesOf(["rad/s", "A", "V"], "axes"), [
    { scale: "y", unit: "rad/s", side: "left", lane: 0 },
    { scale: "y2", unit: "A", side: "right", lane: 0 },
    { scale: "y3", unit: "V", side: "right", lane: 0 },
  ]);
  assert.deepEqual(
    axesOf(["rad/s", "A"], "lanes").map((a) => [a.scale, a.side, a.lane]),
    [
      ["y", "left", 0],
      ["y2", "left", 1],
    ],
  );
  const many = ["a", "b", "c", "d"];
  assert.equal(many.length, MAX_AXES + 1);
  assert.deepEqual(
    axesOf(many, "axes").map((a) => a.lane),
    [0, 1, 2, 3],
  );
});

test("views: a [[results.view]] read in and written out; no view, the first three signals and the whole run", async () => {
  const r = await motorStep();
  assert.equal(r.views.length, 2);
  const none = viewFrom(undefined, r);
  assert.deepEqual(none.signals, firstSignals(r));
  assert.deepEqual(none.signals, ["motor.w", "motor.i", "mass.s"]);
  assert.equal(none.x, null);
  assert.equal(none.mode, "time");

  const v = viewFrom(r.views[1], r);
  assert.deepEqual(v, {
    name: "Speed and command",
    mode: "time",
    signals: ["motor.w", "ctrl.u"],
    hidden: [],
    x: [0.8, 1.6],
    y: {},
    cursors: [1, 1.2],
    displayUnits: { "motor.w": "rpm" },
  });
  // Written out, then read in again: the same view.
  const table = viewTable({ ...v, hidden: ["ctrl.u"], y: { rpm: [0, 1200] } });
  assert.deepEqual(table, {
    name: "Speed and command",
    mode: "time",
    signals: ["motor.w", "ctrl.u"],
    x: [0.8, 1.6],
    y: { rpm: [0, 1200] },
    cursors: [1, 1.2],
    display_units: { "motor.w": "rpm" },
    hidden: ["ctrl.u"],
  });
  assert.deepEqual(viewFrom(table, r), { ...v, hidden: ["ctrl.u"], y: { rpm: [0, 1200] } });
  // The whole run writes no x; unknown signals, a bad mode and a bad range are left out.
  assert.equal("x" in viewTable(none), false);
  const odd = viewFrom({ signals: ["nope", "ctrl.u"], mode: "polar", x: [1], hidden: ["motor.w"] }, r);
  assert.deepEqual([odd.signals, odd.mode, odd.x, odd.hidden], [["ctrl.u"], "time", null, []]);
});

test("drawn: an axis per unit as shown, a colour per signal, the compared file dashed, a hidden one left out", async () => {
  const a = await motorStep();
  const b = await motorStep({ gain: 1.2 });
  const ids = ["motor.w", "motor.i", "ctrl.u"];
  const traces = [...(await loadTraces(a, 0, ids)), ...(await loadTraces(b, 1, ids))];
  const view = { ...viewFrom(a.views[0], a), displayUnits: { "motor.w": "rpm" } };
  const { drawn, axes } = drawnOf(traces, view);
  assert.deepEqual(
    drawn.map((d) => [d.trace.key, d.unit, d.scale, d.slot, d.dash.length > 0]),
    [
      ["0:motor.w", "rpm", "y", 0, false],
      ["1:motor.w", "rpm", "y", 0, true],
      ["0:motor.i", "A", "y2", 1, false],
      ["1:motor.i", "A", "y2", 1, true],
      ["0:ctrl.u", "V", "y3", 2, false],
      ["1:ctrl.u", "V", "y3", 2, true],
    ],
  );
  assert.deepEqual(
    axes.map((x) => x.side),
    ["left", "right", "right"],
  );
  // In rpm: the value and the extent converted.
  const w = drawn[0];
  near(shownAt(w, 2), ((valueAt(w.trace, 2) as number) * 60) / (2 * Math.PI));
  const e = scaleExtent(drawn, "y", 0, 5) as [number, number];
  assert.ok(e[0] >= 0 && e[1] > 900 && e[1] < 1100, `${e}`);
  // Hidden, and a file not shown.
  const fewer = drawnOf(traces, { ...view, hidden: ["motor.i"] }, { files: [true, false] }).drawn;
  assert.deepEqual(
    fewer.map((d) => d.trace.key),
    ["0:motor.w", "0:ctrl.u"],
  );
  // Lanes as asked.
  assert.deepEqual(
    drawnOf(traces, view, { layout: "lanes" }).axes.map((x) => x.lane),
    [0, 1, 2],
  );
});

test("a curve without a unit: on the others' axis where they all have one unit, else its own", () => {
  const of = (...units: string[]) => axisUnits(units.map((unit) => ({ unit })));
  assert.deepEqual(of("", "rad/s"), ["rad/s", "rad/s"]);
  assert.deepEqual(of("rad/s", "", "rad/s", ""), ["rad/s", "rad/s", "rad/s", "rad/s"]);
  assert.deepEqual(of("", "rad/s", "A"), ["", "rad/s", "A"]);
  assert.deepEqual(of("", ""), ["", ""]);
  assert.deepEqual(of("rad/s", "A"), ["rad/s", "A"]);
  // "1" is a unit: it says the number is dimensionless
  assert.deepEqual(of("1", "rad/s"), ["1", "rad/s"]);
  assert.deepEqual(of("", "1"), ["1", "1"]);
  // one of the others shown in another unit than recorded: a number without a unit can't be read beside it
  assert.deepEqual(axisUnits([{ unit: "" }, { unit: "rpm", converted: true }]), ["", "rpm"]);
  assert.deepEqual(axisUnits([{ unit: "" }, { unit: "rpm" }, { unit: "rpm", converted: true }]), ["", "rpm", "rpm"]);
});

/** A speed controller's run: its set point, a number without a unit, the speed it settles at, and a current. */
const controlled = (title = "Speed control", speed: { display_unit?: string } = {}) => {
  const t = [0, 1, 2, 3];
  const run = new LiveResults({
    title,
    results: {
      table: [{ id: "main", kind: "variable" }],
      signal: [
        { id: "set", table: "main", name: "Set point" },
        { id: "w", table: "main", name: "Speed", unit: "rad/s", ...speed },
        { id: "i", table: "main", name: "Current", unit: "A" },
      ],
    },
  });
  run.append(
    "main",
    t.map((at, k) => [at, 10, [0, 6, 9, 10][k]!, [2, 1, 0.5, 0.4][k]!]),
  );
  return run;
};

test("a curve without a unit: the axis says the others' unit, the curve none; it follows each curve in and out", async () => {
  const r = controlled();
  const traces = await loadTraces(r, 0, ["set", "w", "i"]);
  const plot = (signals: string[], opts: Parameters<typeof drawnOf>[2] = {}, displayUnits = {}) => {
    const view = { ...viewFrom({ signals }, r), displayUnits };
    const { drawn, axes } = drawnOf(traces, view, opts);
    return {
      units: drawn.map((d) => d.unit),
      axes: axes.map((a) => a.unit),
      on: drawn.map((d) => axes.find((a) => a.scale === d.scale)!.unit),
      lanes: axes.map((a) => a.lane),
    };
  };
  // the set point alone: nothing has a unit, as before
  assert.deepEqual(plot(["set"]).axes, [""]);
  // beside the speed: one axis, in rad/s, and the set point's own unit is still none
  assert.deepEqual(plot(["set", "w"]), { units: ["", "rad/s"], axes: ["rad/s"], on: ["rad/s", "rad/s"], lanes: [0] });
  // the current comes: two units, so the set point has an axis of its own again
  assert.deepEqual(plot(["set", "w", "i"]).axes, ["", "rad/s", "A"]);
  assert.deepEqual(plot(["set", "w", "i"]).on, ["", "rad/s", "A"]);
  // and goes: shared again
  assert.deepEqual(plot(["set", "w"]).on, ["rad/s", "rad/s"]);
  // lanes: it stands in the speed's lane
  assert.deepEqual(plot(["set", "w"], { layout: "lanes" }).lanes, [0]);
  assert.deepEqual(plot(["set", "w", "i"], { layout: "lanes" }).lanes, [0, 1, 2]);
  // the speed shown in rpm: 10 beside 95 would say the set point is missed, so it keeps its own axis
  assert.deepEqual(plot(["set", "w"], {}, { w: "rpm" }).on, ["", "rpm"]);
  assert.deepEqual(plot(["set", "w"], {}, { w: "rad/s" }).on, ["rad/s", "rad/s"]);
  // the unit its file shows it in counts the same
  const asked = controlled("In rpm", { display_unit: "rpm" });
  const shown = drawnOf(await loadTraces(asked, 0, ["set", "w"]), viewFrom({ signals: ["set", "w"] }, asked));
  assert.deepEqual(
    shown.axes.map((a) => a.unit),
    ["", "rpm"],
  );
});

test("a curve without a unit: its difference goes with the other differences", async () => {
  const [a, b] = [controlled(), controlled("Again")];
  const first = await loadTraces(a, 0, ["set", "w"]);
  const other = await loadTraces(b, 1, ["set", "w"]);
  const differences = [difference(first[0]!, other[0]!), difference(first[1]!, other[1]!)];
  const view = viewFrom({ signals: ["set", "w"] }, a);
  const { drawn, axes } = drawnOf([...first, ...other], view, { differences });
  assert.deepEqual(
    axes.map((x) => x.unit),
    ["rad/s", "Δ rad/s"],
  );
  assert.deepEqual(
    drawn.map((d) => [d.trace.key, d.unit, d.scale]),
    [
      ["0:set", "", "y"],
      ["1:set", "", "y"],
      ["0:w", "rad/s", "y"],
      ["1:w", "rad/s", "y"],
      ["Δ1:set", "Δ ", "y2"],
      ["Δ1:w", "Δ rad/s", "y2"],
    ],
  );
});

test("compare: a run against itself is bit-identical and differs by zero; another gain is neither", async () => {
  const a = await motorStep();
  const same = await motorStep({ title: "Motor step, pole-placed gain" });
  const other = await motorStep({ gain: 1.2 });
  assert.equal(bitIdentical(a, same), true);
  assert.equal(bitIdentical(a, other), false);

  const [wa] = await loadTraces(a, 0, ["motor.w"]);
  const [ws] = await loadTraces(same, 1, ["motor.w"]);
  const [wo] = await loadTraces(other, 1, ["motor.w"]);
  const zero = difference(wa, ws);
  assert.equal(zero.key, "Δ1:motor.w");
  assert.ok(Array.from(zero.minmax.v).every((x) => x === 0));
  const d = difference(wa, wo);
  // On a's time base: b's value there minus a's.
  const i = 500;
  const t = wa.minmax.t[i];
  near(d.minmax.v[i], (valueAt(wo, t) as number) - wa.minmax.v[i], 1e-9);
  assert.ok(Array.from(d.minmax.v).some((x) => Math.abs(x) > 1));

  // Drawn: on its own "Δ unit" axis, converted by scale only.
  const view = { ...viewFrom(undefined, a), signals: ["motor.w"], displayUnits: { "motor.w": "rpm" } };
  const { drawn, axes } = drawnOf([wa], view, { differences: [d] });
  assert.deepEqual(
    axes.map((x) => x.unit),
    ["rpm", "Δ rpm"],
  );
  assert.equal(drawn[1].diff, true);
  assert.equal(drawn[1].conv.offset, 0);
});

test("picker: the signals by path as a tree, each group before what is in it; a search keeps the matches", async () => {
  const r = await motorStep();
  const rows = pickerRows(r);
  assert.deepEqual(
    rows.map((x) => `${"  ".repeat(x.depth)}${x.kind === "group" ? `${x.name}/` : x.name}`),
    ["motor/", "  inertia/", "    w", "  coil/", "    i", "load/", "  mass/", "    s", "ctrl/", "  u", "  mode"],
  );
  const w = rows.find((x) => x.kind === "signal" && x.signal.id === "motor.w");
  assert.ok(w?.kind === "signal" && (w.rows as number) > 1000);
  assert.deepEqual(
    pickerRows(r, "posi").map((x) => x.name),
    ["load", "mass", "s"],
  );
  assert.deepEqual(
    pickerRows(r, "ctrl V").map((x) => x.name),
    ["ctrl", "u"],
  );
  assert.deepEqual(pickerRows(r, "nothing like it"), []);
});

test("x–y: each trace against its own file's first signal; fft: a spectrum of the span", async () => {
  const a = await motorStep();
  const b = await motorStep({ gain: 1.2 });
  const ids = ["motor.w", "motor.i"];
  const traces = [...(await loadTraces(a, 0, ids)), ...(await loadTraces(b, 1, ids))];
  const view = { ...viewFrom(undefined, a), signals: ids };
  const { drawn } = drawnOf(traces, view);
  const pairs = xyPairs(drawn);
  assert.deepEqual(
    pairs.map((p) => [p.x.trace.key, p.y.trace.key]),
    [
      ["0:motor.w", "0:motor.i"],
      ["1:motor.w", "1:motor.i"],
    ],
  );
  const xy = xyData(pairs[0].x, pairs[0].y, 100);
  assert.ok(xy.x.length <= 100 && xy.x.length === xy.y.length);
  near(xy.x[0], drawn[0].trace.minmax.v[0]);
  near(xy.y[0], valueAt(drawn[2].trace, drawn[0].trace.minmax.t[0]) as number);

  // The 10 ms command: its spectrum reaches the Nyquist frequency of its step over the span.
  const [u] = await loadTraces(a, 0, ["ctrl.u"]);
  const du = drawnOf([u], { ...view, signals: ["ctrl.u"] }).drawn[0];
  const s = fftData(du, 0, 5);
  assert.equal(s.f.length, s.db.length);
  assert.ok(s.f.length > 100);
  near(s.f[s.f.length - 1], 50, 0.05);
  assert.deepEqual(fftData(du, 2, 2.01), { f: [], db: [] });
});

test("an app's choice: a file's own name for a signal, the app's colour and dash, a file without it left out", async () => {
  const [a, b] = [await motorStep(), await motorStep({ gain: 1.4, speedId: "rotor.w" })];
  const idIn = (id: string, file: number) => (file === 1 && id === "motor.w" ? "rotor.w" : id);
  const traces = [
    ...(await loadTraces(a, 0, ["motor.w", "motor.i"])),
    ...(await loadTraces(b, 1, ["rotor.w", "motor.i"])),
  ];
  const view = viewFrom({ signals: ["motor.w", "motor.i"] }, a);
  const drawnKeys = (opts: Parameters<typeof drawnOf>[2]) =>
    drawnOf(traces, view, opts).drawn.map((d) => [d.trace.key, d.slot, d.dash.join(" ")]);
  assert.deepEqual(drawnKeys({ idIn }), [
    ["0:motor.w", 0, ""],
    ["1:rotor.w", 0, "6 4"],
    ["0:motor.i", 1, ""],
    ["1:motor.i", 1, "6 4"],
  ]);
  // without the file's own name the renamed signal is not in it
  assert.deepEqual(
    drawnKeys({}).map(([key]) => key),
    ["0:motor.w", "0:motor.i", "1:motor.i"],
  );
  // the app's line by signal and file: a colour a run, dashed where it says so, whatever the file
  const line = (_: string, file: number) => ({ colour: 4 + file, dashed: file === 0 });
  assert.deepEqual(drawnKeys({ idIn, line }), [
    ["0:motor.w", 4, "6 4"],
    ["1:rotor.w", 5, ""],
    ["0:motor.i", 4, "6 4"],
    ["1:motor.i", 5, ""],
  ]);
  // a difference of a renamed signal is its signal's
  const diff = difference(traces[0]!, traces[2]!);
  const made = drawnOf(traces, view, { idIn, differences: [diff] }).drawn.filter((d) => d.diff);
  assert.deepEqual(
    made.map((d) => [d.trace.key, d.slot, d.unit]),
    [["Δ1:rotor.w", 0, "Δ rad/s"]],
  );
  assert.deepEqual(displayUnitsOf(a, ["motor.w"]), {});
});

test("an app's choice: a signal shown in the unit its file asks for", async () => {
  const run = new LiveResults({
    results: {
      table: [{ id: "main", kind: "variable" }],
      signal: [{ id: "a.w", table: "main", unit: "rad/s", display_unit: "rpm" }],
    },
  });
  assert.deepEqual(
    displayUnitsOf(run, ["w"], () => "a.w"),
    { w: "rpm" },
  );
});
