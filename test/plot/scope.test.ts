import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { drawableX, isDrawable, LEAST_X, timeSpan, yScaleRange } from "../../src/scope/interact.ts";
import { findTrigger, spectrum, stats, toCsv, valueAt } from "../../src/scope/math.ts";

test("trigger, spectrum, stats, values and CSV", () => {
  const t = [0, 1, 2, 3, 4, 5],
    v = [0, 2, 0, 2, 0, 2];
  assert.equal(findTrigger(t, v, 1, "rising"), 4.5);
  assert.equal(findTrigger(t, v, 1, "rising", 3), 2.5);
  assert.equal(findTrigger(t, v, 1, "falling"), 3.5);
  assert.equal(findTrigger(t, [0, 0], 1), null);

  const dt = 1 / 64,
    n = 256;
  const sine = Array.from({ length: n }, (_, i) => Math.sin(2 * Math.PI * 8 * i * dt));
  const { f, db } = spectrum(sine, dt);
  const peak = db.indexOf(Math.max(...db));
  assert.equal(f[peak], 8);
  assert.ok(Math.abs(db[peak]) < 1.5, `peak ${db[peak]} dB`); // amplitude 1 reads about 0 dB

  const st = stats(t, v);
  assert.deepEqual([st.min, st.max, st.mean, st.n], [0, 2, 1, 6]);
  assert.equal(valueAt(t, v, 0.5), 1);
  assert.equal(valueAt(t, v, 9), null);
  assert.equal(
    toCsv([
      { label: "a", unit: "m", t: [0, 1], v: [1, 2] },
      { label: "b,c", t: [1], v: [3] },
    ]),
    't (s),a (m),"b,c"\n0,1,\n1,2,3\n',
  );
  // -0, NaN and the infinities as the results format spells them, so the file reads back exactly
  assert.equal(
    toCsv([{ label: "a", t: [0, 0.5, 1, 2], v: [-0, NaN, Infinity, -Infinity] }]),
    "t (s),a\n0,-0\n0.5,NaN\n1,Inf\n2,-Inf\n",
  );
});

test("a window follows a live run and a replay's playhead and is the FFT's segment; a finished run fits whole (simplicial#206)", () => {
  const b: [number, number] = [0, 25];
  assert.deepEqual(timeSpan(b, 10, { live: true, fft: false }), [15, 25]);
  assert.deepEqual(timeSpan(b, undefined, { live: true, fft: false }), [0, 25]);
  // a finished run fits whole
  assert.deepEqual(timeSpan(b, 10, { live: false, fft: false }), [0, 25]);
  // in replay the window ends at the playhead (the cut channels' end), as Simulink's Scope slides it
  assert.deepEqual(timeSpan(b, 10, { live: false, replay: true, fft: false }), [15, 25]);
  assert.deepEqual(timeSpan(b, undefined, { live: false, replay: true, fft: false }), [0, 25]);
  // the FFT analyses the last window, live or not: a stopped run's spectrum doesn't take in its start
  assert.deepEqual(timeSpan(b, 10, { live: false, fft: true }), [15, 25]);
  assert.deepEqual(timeSpan(b, undefined, { live: false, fft: true }), [0, 25]);
});

test("an x range of no width gets room around its one value, any other is as it was (simplicial#594)", () => {
  for (const r of [
    [0, 10],
    [5, 5.001],
    [0, 1e-15],
    [1e6, 1e6 + 1e-5],
  ] as [number, number][])
    assert.equal(drawableX(r, "time"), r);
  assert.deepEqual(drawableX([0, 0], "time"), [0, 1], "a playhead at the start: a second on from it");
  assert.deepEqual(drawableX([3, 3], "time"), [3, 4]);
  assert.deepEqual(drawableX([3, 3], "value"), [2, 4]);
  assert.deepEqual(drawableX([10, 10], "log"), [1, 100]);
  assert.deepEqual(drawableX([0, 0], "log"), [1, 10]);
  assert.deepEqual(drawableX([Number.NaN, Number.NaN], "time"), [0, 1]);
  // what it gives is always wide enough itself, however large the number
  for (const at of [0, 1, -7, 1e9, 1e15, 1e18])
    for (const kind of ["time", "value"] as const) {
      const [lo, hi] = drawableX([at, at], kind);
      assert.ok(isDrawable(lo, hi, LEAST_X), `${kind} at ${at}: ${lo} ${hi}`);
    }
  assert.ok(isDrawable(0, 1e-20), "a y range may be as small as its signal");
  assert.ok(!isDrawable(0, 1e-20, LEAST_X));
  // a y range lost in rounding is a flat line's
  assert.deepEqual(yScaleRange(1, 1 + 1e-15, {}), [0, 2]);
  assert.deepEqual(yScaleRange(2, 2, {}), [1, 3]);
});

test("yScaleRange keeps log-y bounds strictly positive", () => {
  assert.deepEqual(yScaleRange(null, null, { log: true }), [0.1, 10]);
  assert.deepEqual(yScaleRange(0, 0, { log: true }), [0.1, 10]);
  assert.deepEqual(yScaleRange(-2, 5, { log: true }), [0.1, 10]);
  assert.deepEqual(yScaleRange(1, 1, { log: true }), [0.1, 10]);
  const [lo, hi] = yScaleRange(0.01, 1, { log: true });
  assert.ok(lo > 0 && lo < 0.01 && hi > 1);
  // Non-positive cached linear zoom view is ignored when log mode is active.
  assert.deepEqual(
    yScaleRange(1, 100, { log: true, view: [-1, 2] }).map((v) => v > 0),
    [true, true],
  );
  assert.deepEqual(yScaleRange(2, 8, { log: true, view: [2, 8] }), [2, 8]);
  // Linear mode behavior is unchanged.
  assert.deepEqual(yScaleRange(null, null), [-1, 1]);
  assert.deepEqual(yScaleRange(0, 0), [-1, 1]);
  assert.deepEqual(yScaleRange(0, 10), [-0.8, 10.8]);
});

test("the scope imports only React, uPlot and the kit's own token reader, dismiss, icons, Select, number format and the pbr number spelling, so any app can mount it", () => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/scope");
  const files = fs
    .readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.(tsx?|css)$/.test(f) && !f.endsWith(".test.ts"));
  for (const file of files) {
    const src = fs.readFileSync(path.join(dir, file), "utf8");
    for (const m of src.matchAll(/^(import|export)\s+(type\s+)?[^;]*?from\s+"([^"]+)"/gms)) {
      const [, , type, from] = m;
      const ok =
        from.startsWith("./") ||
        ["react", "react/jsx-runtime", "uplot"].includes(from) ||
        from.startsWith("uplot/") ||
        (from === "../widgets/widgetMeta.ts" && type) ||
        (from === "@paperboat/host" && type) ||
        [
          "../theme/drawTokens.ts",
          "../dialogs/dismiss.tsx",
          "../icons/Icon.tsx",
          "../controls/Select.tsx",
          "../values/format.ts",
          "../pbr/numbers.ts", // the results format's number spelling, for the CSV export
        ].includes(from);
      assert.ok(ok, `${file} imports ${from}`);
    }
  }
});

test("lanes: each unit's data in its own band, top first, with round ticks", async () => {
  const { laneRange, laneTicks } = await import("../../src/scope/interact.ts");
  assert.deepEqual(laneRange(-1, 1, 0, 1), [-1, 1]); // one lane: the data's own range
  // Two lanes of span 2, a fifth of a lane apart: the top lane's data sits above the bottom's.
  assert.deepEqual(laneRange(-1, 1, 0, 2, 0.2), [-3.4, 1]);
  assert.deepEqual(laneRange(-1, 1, 1, 2, 0.2), [-1, 3.4]);
  assert.deepEqual(laneTicks(-0.27, 0.27), [-0.2, 0, 0.2]);
  assert.deepEqual(laneTicks(-21.6, 21.6), [-20, 0, 20]);
  assert.deepEqual(laneTicks(1, 1), []);
});

test("the scope's caption chooses by weight, never brackets", () => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/scope");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".tsx"))) {
    const tsx = fs.readFileSync(path.join(dir, file), "utf8");
    assert.doesNotMatch(tsx, /`\[ \$\{/, `${file}: a chosen word is in ink, not [ bracketed ]`);
  }
});
