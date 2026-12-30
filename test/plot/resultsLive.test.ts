// A live run (stage 7): the live source with a reader's shape (src/results/resultsLive.ts), its traces growing as it
// is fed or written anew (MinMax.update, TraceSource.refresh), and the window a live plot shows (src/plot/resultsplot/live.ts):
// tracking and squishing, the trigger, a replay's playhead.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MinMax } from "../../src/plot/core/thin.ts";
import { lastTrigger, liveRange, liveStatus, windowOf } from "../../src/plot/resultsplot/live.ts";
import { loadTraces, TraceSource, valueAt } from "../../src/plot/resultsplot/traces.ts";
import type { TomlTable } from "../../src/pbr/manifest.ts";
import { LiveResults } from "../../src/results/resultsLive.ts";

const manifest = (): TomlTable => ({
  title: "Motor, live",
  results: {
    table: [
      { id: "main", kind: "variable" },
      { id: "modes", kind: "changes" },
    ],
    signal: [
      { id: "w", table: "main", name: "Speed", unit: "rad/s" },
      { id: "i", table: "main", unit: "A", type: "f64" },
      { id: "mode", table: "modes", type: "i64" },
      { id: "on", table: "modes", type: "bool" },
    ],
    view: [{ name: "Speed", signals: ["w"] }],
  },
});

test("a live source has a reader's shape: its tables, signals and views, rows and whole tables, events", async () => {
  const r = new LiveResults(manifest());
  assert.deepEqual(
    r.tables.map((t) => [t.id, t.kind, t.rows]),
    [
      ["main", "variable", 0],
      ["modes", "changes", 0],
    ],
  );
  assert.equal(r.signal("w")?.name, "Speed");
  assert.equal(r.signal("mode")?.interpolation, "linear");
  assert.deepEqual(r.views, [{ name: "Speed", signals: ["w"] }]);
  assert.deepEqual(
    r.columns("modes").map((c) => [c.id, c.type]),
    [
      ["t", "f64"],
      ["mode", "i64"],
      ["on", "bool"],
    ],
  );
  r.append("main", [
    [0, 0, 1.5],
    [0.5, 10, null],
  ]);
  r.append("modes", [[0, 1n, true]]);
  r.event({ t: 0.5, kind: "mode", name: "load on", value: null, note: null });
  assert.equal(r.table("main")?.rows, 2);
  const rows = [];
  for await (const row of r.rows("main")) rows.push(row);
  assert.deepEqual(rows, [
    [0, 0, 1.5],
    [0.5, 10, null],
  ]);
  const modes = [];
  for await (const row of r.rows("modes")) modes.push(row);
  assert.deepEqual(modes, [[0, 1n, true]]);
  const main = await r.readTable("main");
  assert.deepEqual(Array.from(main.t.values as Float64Array), [0, 0.5]);
  assert.deepEqual(main.i.missing && Array.from(main.i.missing), [0, 1]);
  const m = await r.readTable("modes");
  assert.equal(m.mode.type, "i64");
  assert.deepEqual(Array.from(m.mode.values as BigInt64Array), [1n]);
  assert.equal(m.on.type, "bool");
  assert.deepEqual(
    (await r.events()).map((e) => e.name),
    ["load on"],
  );
  // A row of the wrong width, or one going back in time, is refused.
  assert.throws(() => r.append("main", [[1, 2]]), /has 2 cells/);
  assert.throws(() => r.append("main", [[0.1, 0, 0]]), /comes before/);
});

test("append: each change is told, the columns grow in place past their room, by rows or by columns", () => {
  const r = new LiveResults(manifest());
  let told = 0;
  const stop = r.subscribe(() => told++);
  const v0 = r.version;
  for (let k = 0; k < 3000; k++) r.append("main", [[k / 1000, Math.sin(k / 100), k]]);
  assert.equal(told, 3000);
  assert.equal(r.version, v0 + 3000);
  const col = r.doubles("main", "w")!;
  assert.equal(col.n, 3000);
  assert.ok(col.t.length >= 3000, "grown past the first 1024");
  assert.equal(col.v[2999], Math.sin(29.99));
  r.appendColumns("main", { t: [3, 3.001], w: [7, 8], i: [1, 2] });
  assert.equal(r.doubles("main", "i")!.v[3001], 2);
  stop();
  r.finish();
  assert.equal(told, 3001, "no longer told once it stopped listening");
  assert.equal(r.running, false);
});

test("MinMax.update: a pyramid grown by appends answers as one built whole, and cut back too", () => {
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31) * 2 - 1;
  const N = 70_000;
  const t = new Float64Array(N).map((_, i) => i);
  const v = new Float64Array(N).map(() => (rand() > 0.995 ? Number.NaN : rand()));
  const grown = new MinMax(t, v, 0);
  // Appends of uneven sizes, the arrays given again each time (a live table's storage).
  for (let n = 0; n < N; ) {
    n = Math.min(N, n + 1 + Math.floor(Math.abs(rand()) * 5000));
    grown.update(t, v, n);
  }
  const whole = new MinMax(t, v);
  for (let k = 0; k < 200; k++) {
    const a = Math.floor(Math.abs(rand()) * N),
      b = Math.min(N, a + 1 + Math.floor(Math.abs(rand()) * 20_000));
    assert.deepEqual(grown.range(a, b), whole.range(a, b), `[${a}, ${b})`);
  }
  assert.deepEqual(grown.thin(100, 60_000, 400), whole.thin(100, 60_000, 400));
  // Cut back to a playhead, then grown again: as one built at each length.
  grown.update(t, v, 12_345);
  assert.deepEqual(grown.extent(0, N), new MinMax(t, v, 12_345).extent(0, N));
  grown.update(t, v, 50_000);
  assert.deepEqual(grown.range(0, 50_000), new MinMax(t, v, 50_000).range(0, 50_000));
});

test("a live source's traces grow on refresh, and stop at a replay's playhead", async () => {
  const r = new LiveResults(manifest());
  r.append("main", [[0, 1, 0]]);
  r.append("modes", [[0, 1, false]]);
  const src = new TraceSource(r);
  const [w, mode] = await src.traces(["w", "mode"]);
  assert.equal(w.minmax.n, 1);
  assert.equal(mode.style, "hold");
  assert.equal(src.refresh(), false, "nothing new");
  for (let k = 1; k <= 2000; k++) r.append("main", [[k / 100, k, 0]]);
  r.append("modes", [[10, 2, true]]);
  assert.equal(src.refresh(), true);
  assert.equal(w.minmax.n, 2001);
  assert.equal(valueAt(w, 15.005), 1500.5);
  assert.equal(valueAt(mode, 12, 20), 2);
  // The playhead at 5 s: the traces end there; moved on, they come back.
  r.cut(5);
  src.refresh();
  assert.equal(w.minmax.n, 501);
  assert.equal(valueAt(w, 6), null);
  assert.equal(mode.minmax.n, 1);
  r.cut(null);
  src.refresh();
  assert.equal(w.minmax.n, 2001);
  assert.deepEqual(
    (await r.readTable("main")).t.values.length,
    2001,
    "the reader's shape shows what the cut shows, and all again after",
  );
});

test("replace writes a table anew and its traces read it all again; resume runs a finished source again", async () => {
  const r = new LiveResults(manifest());
  r.appendColumns("main", { t: [0, 1, 2, 3], w: [0, 10, 20, 30], i: [1, 1, 1, 1] });
  const src = new TraceSource(r);
  const [w] = await src.traces(["w"]);
  assert.deepEqual(w.minmax.extent(0, 3), [0, 30]);
  // fewer rows, other values: what was there goes, the pyramid is made again from its first sample
  r.replace("main", { t: [0, 2], w: [-5, 5], i: [2, 2] });
  assert.equal(r.table("main")?.rows, 2);
  assert.equal(r.doubles("main", "w")?.writes, 1);
  assert.equal(src.refresh(), true);
  assert.deepEqual(w.minmax.extent(0, 3), [-5, 5]);
  assert.equal(valueAt(w, 1), 0);
  assert.equal(src.refresh(), false, "read once");
  // the same rows written anew with the same length: still read again
  r.replace("main", { t: [0, 2], w: [7, 9], i: [2, 2] });
  assert.equal(src.refresh(), true);
  assert.deepEqual(w.minmax.extent(0, 3), [7, 9]);
  r.finish();
  assert.equal(r.running, false);
  const v = r.version;
  r.resume();
  assert.deepEqual([r.running, r.version], [true, v + 1]);
  r.resume();
  assert.equal(r.version, v + 1, "running already: no change");
});

test("windows: tracking follows a live run and a replay's playhead, squishing shows it whole, a finished run whole", () => {
  const b: [number, number] = [0, 25];
  assert.equal(windowOf("tracking"), 10);
  assert.equal(windowOf("squishing"), undefined);
  assert.deepEqual(liveRange({ bounds: b, span: "tracking", window: 4, running: true }).x, [21, 25]);
  assert.deepEqual(liveRange({ bounds: b, span: "tracking", running: true }).x, [15, 25]);
  assert.deepEqual(liveRange({ bounds: b, span: "squishing", running: true }).x, [0, 25]);
  // a finished run fits whole; at a replay's playhead (the run's end there), the window ends at it
  assert.deepEqual(liveRange({ bounds: b, span: "tracking", running: false }).x, [0, 25]);
  assert.deepEqual(liveRange({ bounds: [0, 12], span: "tracking", running: false, replay: true }).x, [2, 12]);
  // the fft analyses the last window, even of a finished run
  assert.deepEqual(liveRange({ bounds: b, span: "tracking", running: false, fft: true }).x, [15, 25]);
  assert.deepEqual(liveRange({ bounds: null, span: "tracking", running: true }), { x: null, triggered: null });
});

test("trigger: the window holds at the last edge across the level, at its position; armed, it holds the last", () => {
  // A square wave of period 2 s: up at 1, 3, 5…; down at 2, 4, 6….
  const n = 1001;
  const t = new Float64Array(n).map((_, i) => i / 100);
  const v = new Float64Array(n).map((_, i) => (Math.floor(t[i]) % 2 === 1 ? 1 : -1));
  const src = new MinMax(t, v);
  const b: [number, number] = [0, 10];
  const rising = { source: "sq", level: 0 };
  const r = liveRange({ bounds: b, span: "tracking", window: 2, running: true, trigger: rising, source: src });
  // the last rising edge with room after it for 90 % of the window: before 10 − 1.8 = 8.2, so at 7 (interpolated)
  assert.ok(r.triggered !== null && Math.abs(r.triggered - 6.995) < 0.01, `${r.triggered}`);
  assert.ok(Math.abs(r.x![0] - (r.triggered! - 0.2)) < 1e-9 && Math.abs(r.x![1] - (r.triggered! + 1.8)) < 1e-9);
  const falling = liveRange({
    bounds: b,
    span: "tracking",
    window: 2,
    running: true,
    trigger: { ...rising, edge: "falling", position: 50 },
    source: src,
  });
  assert.ok(Math.abs(falling.triggered! - 7.995) < 0.01, `${falling.triggered}`);
  // a level it never reaches: armed, the window held (or the run's last)
  const never = { ...rising, level: 5 };
  assert.deepEqual(liveRange({ bounds: b, span: "tracking", window: 2, running: true, trigger: never, source: src }), {
    x: [8, 10],
    triggered: null,
  });
  assert.deepEqual(
    liveRange({ bounds: b, span: "tracking", window: 2, running: true, trigger: never, source: src, held: [3, 5] }).x,
    [3, 5],
  );
  // a long run finds its last edge as fast: only the samples near the window are read first
  assert.ok(Math.abs(lastTrigger(src, rising, 4, 0.5)! - 2.995) < 0.01);
  assert.equal(lastTrigger(src, never, 10, 2), null);
  // armed again at 7.5 s: the edges before don't fire it, the next one does
  const again = { bounds: b, span: "tracking" as const, window: 2, running: true, trigger: rising, source: src };
  assert.equal(liveRange({ ...again, after: 7.5 }).triggered, null);
  assert.ok(Math.abs(liveRange({ ...again, bounds: [0, 12], after: 7.5 }).triggered! - 8.995) < 0.01);
  assert.equal(lastTrigger(src, rising, 8.2, 2, 7.5), null);
  // the status a Scope's caption says
  assert.equal(liveStatus({ running: true, frozen: false, trigger: rising, triggered: null }), "armed");
  assert.equal(liveStatus({ running: true, frozen: false, trigger: rising, triggered: 7 }), "triggered");
  assert.equal(liveStatus({ running: true, frozen: true, triggered: null }), "frozen");
  assert.equal(liveStatus({ running: true, frozen: false, triggered: null }), "live");
  assert.equal(liveStatus({ running: false, frozen: false, triggered: null }), "result");
});

test("a run that is over, from its columns: traces as a file's, null a gap, and no live run", async () => {
  const run = LiveResults.over({
    title: "Pinned",
    t: [0, 1, 2],
    columns: [
      { id: "x(1)", name: "x[1]", unit: "m", values: [1, null, 3] },
      { id: "y", values: [4, 5, 6] },
    ],
  });
  assert.deepEqual([run.live, run.running, run.manifest.title], [false, false, "Pinned"]);
  assert.equal(new LiveResults(manifest()).live, true);
  assert.deepEqual(
    run.signals.map((s) => [s.id, s.name, s.unit]),
    [
      ["x(1)", "x[1]", "m"],
      ["y", undefined, undefined],
    ],
  );
  const [x, y] = await loadTraces(run);
  assert.equal(valueAt(x!, 1), null);
  assert.equal(valueAt(y!, 0.5), 4.5);
  assert.deepEqual(y!.minmax.extent(0, 2), [4, 6]);
});
