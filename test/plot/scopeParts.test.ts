// The Scope's pure parts (src/plot/scope/data.ts, save.ts): the window it shows, the data it gives uPlot in each mode, and
// the cursors' values as text, apart from the component.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { channelBounds, scopeData, scopeXRange, type Shown, type XRangeInput } from "../../src/plot/scope/data.ts";
import { cursorLines } from "../../src/plot/scope/save.ts";

const t = Array.from({ length: 101 }, (_, i) => i / 10); // 0 to 10 s
const ch = (id: string, values: number[], unit?: string): Shown["c"] => ({
  id,
  label: id,
  unit,
  buf: { times: t, values },
});
const sine = ch(
  "u",
  t.map((s) => Math.sin(s)),
  "V",
);
const ramp = ch(
  "i",
  t.map((s) => s / 10),
  "A",
);
const shown: Shown[] = [
  { c: sine, k: 0 },
  { c: ramp, k: 1 },
];
const range = (o: Partial<XRangeInput>) =>
  scopeXRange({
    shown,
    channels: [sine, ramp],
    mode: "time",
    frozen: false,
    viewX: null,
    window: undefined,
    timeSpanMode: "squishing",
    trigger: undefined,
    live: false,
    replay: false,
    triggered: null,
    onTriggered: () => {},
    onSingle: () => {},
    ...o,
  });

test("bounds: the first and last time over the shown channels, null before a sample", () => {
  assert.deepEqual(channelBounds(shown), [0, 10]);
  const empty: Shown["c"] = { id: "e", label: "e", buf: { times: [], values: [] } };
  assert.equal(channelBounds([{ c: empty, k: 0 }]), null);
  assert.equal(channelBounds([]), null);
});

test("the window: the whole run, a frozen view, a window that follows a live run, or the trigger's", async () => {
  assert.deepEqual(range({}), [0, 10], "squishing: the whole run");
  assert.deepEqual(range({ frozen: true, viewX: [2, 3] }), [2, 3], "frozen: the user's view");
  assert.deepEqual(range({ viewX: [2, 3] }), [0, 10], "a view is kept only while frozen");
  assert.deepEqual(range({ live: true, timeSpanMode: "tracking", window: 4 }), [6, 10], "tracking: the last 4 s");
  assert.equal(range({ shown: [] }), null);

  // a rising edge through 0 in the last quarter of the run, the trigger at a tenth of the window
  const found: number[] = [];
  let single = 0;
  const w = range({
    trigger: { source: "u", level: 0, edge: "rising", single: true },
    live: true,
    onTriggered: (at) => found.push(at),
    onSingle: () => single++,
  });
  await Promise.resolve();
  assert.equal(found.length, 1, "told the trigger time");
  const T = found[0];
  assert.ok(Math.abs(T - 2 * Math.PI) < 0.1, `the rising edge near 2π, at ${T}`);
  assert.deepEqual(w, [T - 0.1 * 2.5, T + 0.9 * 2.5], "a quarter of the run wide, the edge at 10 %");
  assert.equal(single, 1, "a single trigger on a live run freezes it");
  range({ trigger: { source: "u", level: 0 }, triggered: T, onTriggered: (at) => found.push(at) });
  await Promise.resolve();
  assert.equal(found.length, 1, "the same time is not told again");
});

test("the data: time joins the channels on one x, xy plots each after the first against it, fft keeps each peak", () => {
  const time = scopeData("time", shown, () => null, new Map());
  assert.equal(time.length, 3);
  assert.equal(time[0].length, t.length);
  const one = scopeData("time", shown.slice(0, 1), () => null, new Map());
  assert.deepEqual(one[0], t);
  const xy = scopeData("xy", shown, () => null, new Map()) as unknown as [null, [number[], number[]]];
  assert.equal(xy[0], null);
  assert.deepEqual(xy[1][0], sine.buf.values);
  assert.deepEqual(xy[1][1], ramp.buf.values);
  const peaks = new Map<string, number>();
  const tone = ch(
    "tone",
    t.map((s) => Math.sin(2 * Math.PI * 2 * s)),
  );
  scopeData("fft", [{ c: tone, k: 0 }], () => [0, 10], peaks);
  assert.ok(Math.abs(peaks.get("tone")! - 2) < 0.2, `a 2 Hz tone peaks at 2 Hz, not ${peaks.get("tone")}`);
  assert.deepEqual(
    scopeData("time", [], () => null, new Map()),
    [[]],
  );
});

test("the cursors' values as text: their times, Δt, 1/Δt, and each channel's change with its unit", () => {
  assert.deepEqual(cursorLines([1, 3], shown).split("\n"), [
    "t1 1.000 s",
    "t2 3.000 s",
    "Δt 2.000 s",
    "1/Δt 0.500 Hz",
    "Δu -0.700 V",
    "Δi 0.200 A",
  ]);
});

// The Scope's component, beside ResultsPlot since stage 7 (paperboat-ui#307): what its folder may import, and its
// caption's choices in ink. scope.test.ts checks the same of src/scope/, where its maths stays.
const scopeDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../src/plot/scope");
const scopeFiles = fs.readdirSync(scopeDir).filter((f) => /\.(tsx?|css)$/.test(f));

test("the Scope's component imports only React, uPlot, the plot's own files, the Scope's maths and a few kit files", () => {
  for (const file of scopeFiles) {
    const src = fs.readFileSync(path.join(scopeDir, file), "utf8");
    for (const m of src.matchAll(/^(import|export)\s+(type\s+)?[^;]*?from\s+"([^"]+)"/gms)) {
      const [, , type, from] = m;
      const ok =
        from.startsWith("./") ||
        ["react", "react/jsx-runtime", "uplot"].includes(from) ||
        (from.startsWith("../") && !from.startsWith("../../")) || // the plot's own files: its core, ResultsPlot
        from.startsWith("../../scope/") ||
        (from === "../../widgets/widgetMeta.ts" && type) ||
        [
          "../../theme/drawTokens.ts",
          "../../dialogs/dismiss.tsx",
          "../../icons/Icon.tsx",
          "../../controls/Select.tsx",
          "../../values/format.ts",
        ].includes(from);
      assert.ok(ok, `${file} imports ${from}`);
    }
  }
});

test("the Scope's caption chooses by weight, never brackets", () => {
  for (const file of scopeFiles.filter((f) => f.endsWith(".tsx"))) {
    const tsx = fs.readFileSync(path.join(scopeDir, file), "utf8");
    assert.doesNotMatch(tsx, /`\[ \$\{/, `${file}: a chosen word is in ink, not [ bracketed ]`);
  }
});
