// The Scope's parts apart from the component: its channels as a live source (source.ts) and the window ResultsPlot shows
// of them, the legend's fft peaks (data.ts), and the cursors' values as text (save.ts).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { type LiveTrigger, liveRange } from "../../src/plot/resultsplot/live.ts";
import { TraceSource, timeSpan } from "../../src/plot/resultsplot/traces.ts";
import { channelBounds, scopePeaks, type Shown } from "../../src/plot/scope/data.ts";
import { cursorLines } from "../../src/plot/scope/save.ts";
import { ScopeSource } from "../../src/plot/scope/source.ts";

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
/** The Scope's channels as ResultsPlot reads them: the source, and the window it shows for these settings. */
const shownBy = async (
  channels: readonly Shown["c"][],
  o: { live?: boolean; replay?: boolean; span?: "tracking" | "squishing"; window?: number; trigger?: LiveTrigger } = {},
) => {
  const results = new ScopeSource().sync(channels, o.live ?? false, o.replay ?? false);
  const traces = await new TraceSource(results).traces(channels.map((c) => c.id));
  const source = o.trigger ? (traces.find((tr) => tr.signal.id === o.trigger!.source)?.minmax ?? null) : null;
  return liveRange({
    bounds: timeSpan(traces),
    span: o.span ?? "squishing",
    window: o.window,
    running: results.running,
    replay: results.playhead !== null,
    trigger: o.trigger,
    source,
  });
};

test("bounds: the first and last time over the shown channels, null before a sample", () => {
  assert.deepEqual(channelBounds(shown), [0, 10]);
  const empty: Shown["c"] = { id: "e", label: "e", buf: { times: [], values: [] } };
  assert.equal(channelBounds([{ c: empty, k: 0 }]), null);
  assert.equal(channelBounds([]), null);
});

test("the channels as a live source: a table and a signal each, appended as they grow, written anew when not", async () => {
  const times = [0, 1, 2],
    values = [5, 6, 7];
  const c: Shown["c"] = { id: "a", label: "A", unit: "V", buf: { times, values } };
  const src = new ScopeSource();
  const r = src.sync([c, ramp], true, false);
  assert.deepEqual(
    r.signals.map((s) => [s.id, s.name, s.unit ?? "", s.table]),
    [
      ["a", "A", "V", "c0"],
      ["i", "i", "A", "c1"],
    ],
  );
  assert.equal(r.running, true);
  assert.equal(r.doubles("c0", "a")?.n, 3);
  // grown: the new samples appended, the arrays' first rows as they were
  times.push(3, 4);
  values.push(8, 9);
  assert.equal(src.sync([c, ramp], true, false), r, "the same source");
  const grown = r.doubles("c0", "a")!;
  assert.deepEqual([grown.n, grown.writes, ...grown.v.subarray(0, 5)], [5, 0, 5, 6, 7, 8, 9]);
  // thinned by the host (the first samples differ): written anew
  c.buf = { times: [0, 2, 4], values: [5, 7, 9] };
  src.sync([c, ramp], true, false);
  const thinned = r.doubles("c0", "a")!;
  assert.deepEqual([thinned.n, thinned.writes, ...thinned.t.subarray(0, 3)], [3, 1, 0, 2, 4]);
  // nothing new: nothing changes
  const v = r.version;
  src.sync([c, ramp], true, false);
  assert.equal(r.version, v);
  // stopped, then a replay's playhead: the source finished and cut at the channels' end
  src.sync([c, ramp], false, false);
  assert.equal(r.running, false);
  src.sync([c, ramp], false, true);
  assert.equal(r.playhead, 10);
  // another channel: another source
  assert.notEqual(src.sync([c], false, false), r);
});

/** What a source holds of its first channel: its samples, and how often they were written anew. */
function held(r: ReturnType<ScopeSource["sync"]>) {
  const col = r.doubles("c0", "a")!;
  return { t: [...col.t.subarray(0, col.n)], v: [...col.v.subarray(0, col.n)], writes: col.writes };
}
const channelA = (times: ArrayLike<number>, values: ArrayLike<number>): Shown["c"] => ({
  id: "a",
  label: "A",
  buf: { times, values },
});

test("another run is drawn, though its count and ends are the last one's", () => {
  const src = new ScopeSource();
  const r = src.sync([channelA([0, 1, 2], [0, 1, 0])], false, false);
  assert.equal(src.span(0, [0, 1, 0]), 1);
  src.sync([channelA([0, 1, 2], [0, 5, 0])], false, false);
  assert.deepEqual(held(r), { t: [0, 1, 2], v: [0, 5, 0], writes: 1 });
  assert.equal(src.span(0, [0, 5, 0]), 5, "the readout's digits are for the new values");
  // the same values at other times between the same ends
  src.sync([channelA([0, 1.5, 2], [0, 5, 0])], false, false);
  assert.deepEqual(held(r), { t: [0, 1.5, 2], v: [0, 5, 0], writes: 2 });
});

test("a longer run that comes in one go replaces the last one, it isn't added to it", () => {
  const src = new ScopeSource();
  const r = src.sync([channelA([0, 1, 2], [1, 2, 3])], false, false);
  src.sync([channelA([0, 1, 2, 3, 4], [1, 7, 3, 4, 5])], false, false);
  assert.deepEqual(held(r), { t: [0, 1, 2, 3, 4], v: [1, 7, 3, 4, 5], writes: 1 });
});

test("a replay's playhead over the same arrays: forward appends, back replaces", () => {
  const t = Float64Array.from([0, 1, 2, 3, 4, 5]),
    v = Float64Array.from([10, 11, 12, 13, 14, 15]);
  // as Simplicial's `until`: another buffer at each step, over the run's own arrays
  const at = (n: number) => channelA(t.subarray(0, n), v.subarray(0, n));
  const src = new ScopeSource();
  const r = src.sync([at(3)], false, true);
  for (const [n, writes] of [
    [5, 0],
    [2, 1],
    [4, 1],
    [4, 1],
    [6, 1],
    [1, 2],
  ]) {
    src.sync([at(n)], false, true);
    assert.deepEqual(held(r), { t: [...t.subarray(0, n)], v: [...v.subarray(0, n)], writes }, `the playhead at ${n}`);
  }
});

test("arrays filled anew in place are read anew; a sample with no value is the same sample still", () => {
  const times = [0, 1, 2],
    values = [1, Number.NaN, 3];
  const src = new ScopeSource();
  const r = src.sync([channelA(times, values)], true, false);
  const v = r.version;
  src.sync([channelA(times, values)], true, false);
  assert.equal(r.version, v, "nothing new: nothing changes");
  values[1] = 2;
  src.sync([channelA(times, values)], true, false);
  assert.deepEqual(held(r), { t: [0, 1, 2], v: [1, 2, 3], writes: 1 });
  values[1] = Number.NaN;
  src.sync([channelA(times, values)], true, false);
  assert.equal(held(r).writes, 2, "a value that went is another run too");
});

test("the window, as ResultsPlot works it out: the whole run, the last window of a live run or a replay, the trigger's", async () => {
  assert.deepEqual((await shownBy([sine, ramp])).x, [0, 10], "squishing: the whole run");
  assert.deepEqual((await shownBy([sine, ramp], { live: true, span: "tracking", window: 4 })).x, [6, 10]);
  assert.deepEqual((await shownBy([sine, ramp], { span: "tracking", window: 4 })).x, [0, 10], "finished: whole");
  assert.deepEqual((await shownBy([sine, ramp], { replay: true, span: "tracking", window: 4 })).x, [6, 10]);
  // a rising edge through 0 in the last quarter of the run, the trigger at a tenth of the window
  const { x, triggered } = await shownBy([sine, ramp], { live: true, trigger: { source: "u", level: 0 } });
  assert.ok(triggered !== null && Math.abs(triggered - 2 * Math.PI) < 0.1, `the rising edge near 2π, at ${triggered}`);
  assert.deepEqual(x, [triggered - 0.1 * 2.5, triggered + 0.9 * 2.5], "a quarter of the run wide, the edge at 10 %");
});

test("the legend's fft peaks: each channel's highest, over the last window or the whole run", () => {
  const tone = ch(
    "tone",
    t.map((s) => Math.sin(2 * Math.PI * 2 * s)),
  );
  const peaks = scopePeaks([{ c: tone, k: 0 }], undefined, { live: false, replay: false });
  assert.ok(Math.abs(peaks.get("tone")! - 2) < 0.2, `a 2 Hz tone peaks at 2 Hz, not ${peaks.get("tone")}`);
  assert.equal(scopePeaks([], 4, { live: true, replay: false }).size, 0);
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

test("the Scope's component imports only React, uPlot, the plot's own files, the Scope's maths, the live source and a few kit files", () => {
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
        (from === "../../pbr/manifest.ts" && type) ||
        from === "../../results/resultsLive.ts" || // the channels as a live source
        [
          "../../theme/drawTokens.ts",
          "../../controls/controls.tsx", // More's switch and joined boxes
          "../../controls/Key.tsx",
          "../../menus/Menu.tsx", // More's and Add signal's items, the plot's Export among them
          "../../dialogs/Popover.tsx",
          "../../icons/Icon.tsx",
          "../../controls/Select.tsx",
          "../../values/format.ts",
          "../../commands/keys.ts", // its menus' keys as the machine shows them (describe), pure
          "../../plainHttp.ts", // copying its cursors, over plain http too; imports nothing
        ].includes(from);
      assert.ok(ok, `${file} imports ${from}`);
    }
  }
});

test("the Scope's words are chosen by weight, never brackets", () => {
  for (const file of scopeFiles.filter((f) => f.endsWith(".tsx"))) {
    const tsx = fs.readFileSync(path.join(scopeDir, file), "utf8");
    assert.doesNotMatch(tsx, /`\[ \$\{/, `${file}: a chosen word is in ink, not [ bracketed ]`);
  }
});

test("a channel's span reads each sample once for each state of the data", () => {
  let reads = 0;
  const counted = (a: number[]) =>
    new Proxy(a, {
      get(of, key, self) {
        if (typeof key === "string" && /^\d+$/.test(key)) reads++;
        return Reflect.get(of, key, self);
      },
    });
  const times = Array.from({ length: 1000 }, (_, i) => i),
    values = times.map((i) => i % 100);
  const c = (v: number[], at = times): Shown["c"] => ({ id: "a", label: "A", buf: { times: at, values: counted(v) } });
  const src = new ScopeSource();
  const spanOf = (channel: Shown["c"]) => {
    src.sync([channel], true, false);
    reads = 0;
    return src.span(0, channel.buf.values);
  };
  const channel = c(values);
  assert.equal(spanOf(channel), 99);
  assert.equal(reads, 1000);
  assert.equal(spanOf(channel), 99);
  assert.equal(reads, 0, "the same data isn't read again");
  times.push(1000, 1001);
  values.push(-1, 200);
  assert.equal(spanOf(channel), 201);
  assert.equal(reads, 2, "only the samples that came");
  // written anew (another first time, fewer samples): all of it, and what was gone no longer counts
  assert.equal(spanOf(c([5, 6, 9], [7, 8, 9])), 4);
  assert.equal(reads, 3);
  assert.equal(spanOf(c([5, 5, 5], [8, 9, 10])), undefined, "a flat channel has none");
});
