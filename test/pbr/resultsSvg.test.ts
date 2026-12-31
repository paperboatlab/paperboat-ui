// Export › Picture's SVG and the static form (`resultsSvg`), in Node with no DOM: the motor step (test/fixtures/
// motorStep.ts) drawn in each mode and theme matches its golden SVG in test/fixtures/svg/. `UPDATE_SVG=1` writes them
// again; look at each before committing it.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { drawnOf, viewFrom } from "../../src/plot/resultsplot/model.ts";
import { loadTraces } from "../../src/plot/resultsplot/traces.ts";
import { drawnFigure, figureSvg, padded, resultsFigure, resultsSvg, SVG_INKS } from "../../src/results/svg.ts";
import { LiveResults } from "../../src/results/resultsLive.ts";
import { motorStep } from "../fixtures/motorStep.ts";

const DIR = fileURLToPath(new URL("../fixtures/svg/", import.meta.url));

function golden(name: string, svg: string) {
  const file = join(DIR, name);
  if (process.env.UPDATE_SVG || !existsSync(file)) {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(file, svg);
    if (!process.env.UPDATE_SVG) assert.fail(`${name} was missing: written, look at it and run again`);
  }
  assert.equal(svg, readFileSync(file, "utf8"), `${name} differs from its golden SVG (UPDATE_SVG=1 writes it)`);
}

test("resultsSvg: the file's first view, light and dark", async () => {
  const run = await motorStep();
  golden("motor-view.svg", await resultsSvg(run));
  golden("motor-view-dark.svg", await resultsSvg(run, { theme: "dark" }));
});

test("resultsSvg: a lane per unit, a span and a display unit, events, a held signal to the end", async () => {
  const run = await motorStep();
  const svg = await resultsSvg(run, {
    view: { signals: ["motor.w", "motor.i", "ctrl.u"], x: [0.5, 2], display_units: { "motor.w": "rpm" } },
    layout: "lanes",
    title: false,
    width: 640,
    height: 420,
  });
  assert.match(svg, /rpm/);
  assert.match(svg, /load on/);
  assert.doesNotMatch(svg, /Motor step/);
  golden("motor-lanes.svg", svg);
});

test("resultsSvg: a compared run dashed; x–y and fft", async () => {
  const [a, b] = [await motorStep(), await motorStep({ gain: 1.4, title: "Motor step, higher gain" })];
  const svg = await resultsSvg([a, b], { view: { signals: ["motor.w"] } });
  assert.match(svg, /stroke-dasharray="6 4"/);
  golden("motor-compare.svg", svg);
  golden("motor-xy.svg", await resultsSvg(a, { view: { mode: "xy", signals: ["motor.w", "motor.i"] } }));
  golden("motor-fft.svg", await resultsSvg(a, { view: { mode: "fft", signals: ["motor.i"] } }));
});

test("figureSvg: open axes, as a live plot: no frame, the lines across alone, marks at the numbers", () => {
  const fig = {
    x: { label: "t", range: [0, 2] as [number, number] },
    axes: [{ unit: "", side: "left" as const, lane: 0, range: [-80, 180] as [number, number] }],
    series: [{ x: [0, 2], y: [180, 0], axis: 0, slot: 0, dash: [] }],
    legend: [],
  };
  const lines = (svg: string) =>
    [...svg.matchAll(/<line x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)" stroke="([^"]+)"/g)].map(
      ([, x1, y1, x2, y2, stroke]) => ({ w: Math.abs(+x2 - +x1), h: Math.abs(+y2 - +y1), stroke }),
    );
  const framed = figureSvg(fig);
  assert.match(framed, /<rect x=/, "a frame by default");
  assert.ok(
    lines(framed).some((l) => !l.w),
    "lines up by default",
  );
  const across = figureSvg({ ...fig, frame: false, grid: "y" });
  assert.doesNotMatch(across, /<rect x="[\d.]+" y="[\d.]+"[^>]*fill="none"/);
  assert.ok(lines(across).length && lines(across).every((l) => !l.h && l.w > 100), "the lines across alone");
  const marked = figureSvg({ ...fig, frame: false, grid: false, ticks: 3 });
  const marks = lines(marked);
  assert.ok(
    marks.every((l) => Math.max(l.w, l.h) === 3 && l.stroke === SVG_INKS.light.strong),
    "marks alone",
  );
  assert.ok(marks.some((l) => l.w === 3) && marks.some((l) => l.h === 3), "on both axes");
  // where the plot begins: the clip's left edge, nearer the picture's with open axes
  const left = (svg: string) => Number(/<clipPath id="lane0"><rect x="([\d.]+)"/.exec(svg)![1]);
  assert.ok(left(across) < left(framed));
  const unit = { ...fig, axes: [{ ...fig.axes[0], unit: "deg" }] };
  assert.match(figureSvg(unit), /transform="rotate\(-90[^>]*>deg</, "a unit beside its axis");
  assert.match(
    figureSvg({ ...unit, frame: false }),
    /<text x="[\d.]+" y="12" text-anchor="end"[^>]*>deg</,
    "over its numbers",
  );
  // Plot2D's own numbers and lines, asked for
  const live = figureSvg({ ...fig, frame: false, grid: false, ticks: 5, text: 11, stroke: 2, count: 8 });
  assert.match(live, /font-size="11"/);
  assert.match(live, /stroke-width="2" stroke-linejoin/);
  assert.match(live, />-50</, "a number every 50");
  const under = (svg: string) => Number(/y="([\d.]+)" text-anchor="middle"/.exec(svg)![1]);
  assert.equal(under(live), under(figureSvg(fig)) + 4, "the x axis' words clear its marks");
  // two units share the plot: the numbers in their lines' colours in a frame, muted with open axes
  const two = {
    ...fig,
    axes: [
      { ...fig.axes[0], unit: "deg" },
      { unit: "V", side: "right" as const, lane: 0, range: [-1, 1] as [number, number] },
    ],
    series: [fig.series[0]!, { x: [0, 2], y: [0, 1], axis: 1, slot: 1, dash: [] }],
  };
  const inks = (svg: string) => [...svg.matchAll(/fill="([^"]+)">(?:deg|V)</g)].map((m) => m[1]);
  assert.deepEqual(inks(figureSvg(two)), [SVG_INKS.light.series[0], SVG_INKS.light.series[1]]);
  assert.deepEqual(inks(figureSvg({ ...two, frame: false })), [SVG_INKS.light.muted, SVG_INKS.light.muted]);
});

test("drawnFigure: two signals in one colour each have their name", async () => {
  const run = await motorStep();
  const view = viewFrom({ signals: ["motor.w", "motor.i"] }, run);
  const traces = await loadTraces(run, 0, view.signals);
  const { drawn, axes } = drawnOf(traces, view, { line: () => ({ colour: 2 }) });
  const fig = drawnFigure(drawn, axes, { mode: "time", x: [0, 5] });
  assert.deepEqual(
    fig.legend.map((l) => [l.label, l.slot]),
    [
      ["Motor speed", 2],
      ["Current", 2],
    ],
  );
});

test("resultsSvg: a run of one sample is a dot at the start of a second", async () => {
  const run = new LiveResults({
    results: { table: [{ id: "main", kind: "variable" }], signal: [{ id: "x", table: "main", name: "x" }] },
  });
  run.append("main", [[0, 2]]);
  const svg = await resultsSvg(run);
  assert.match(svg, /<circle cx="52" /);
  assert.match(svg, /text-anchor="middle"[^>]*>1<\/text>/, "the axis goes to 1 s");
  assert.doesNotMatch(svg, /NaN|Infinity/);
  run.append("main", [[1, 3]]);
  assert.doesNotMatch(await resultsSvg(run), /<circle/);
});

test("figureSvg: a gap at NaN, stairs held to the end, text escaped, no DOM", () => {
  const svg = figureSvg(
    {
      title: "a < b & c",
      x: { label: "t (s)", range: [0, 4] },
      axes: [{ unit: "V", side: "left", lane: 0, range: padded([0, 2]) }],
      series: [
        { x: [0, 1, 2, 3, 4], y: [0, 1, Number.NaN, 2, 1], axis: 0, slot: 0, dash: [] },
        { x: [0, 1], y: [1, 2], axis: 0, slot: 1, dash: [], stairs: true, until: 4 },
      ],
      legend: [{ label: "x", unit: "V", slot: 0, dash: [] }],
    },
    { width: 200, height: 120, inks: SVG_INKS.dark },
  );
  assert.match(svg, /a &lt; b &amp; c/);
  assert.equal((svg.match(/<path d="M/g) ?? []).length, 2);
  assert.match(svg, /d="M[^"]*L[^"]*M/, "NaN starts the line again");
  assert.match(svg, /M[\d.]+ [\d.]+H[\d.]+V[\d.]+H188V[\d.]+"/, "stairs, then held to 4 s");
  assert.match(svg, new RegExp(SVG_INKS.dark.paper));
  assert.equal(typeof (globalThis as { document?: unknown }).document, "undefined");
});

test("figureSvg: a value alone between two gaps is a dot, and the lines beside it stay", () => {
  const N = Number.NaN;
  const figure = (y: number[], stairs?: boolean) =>
    figureSvg({
      x: { label: "t", range: [0, 6] },
      axes: [{ unit: "", side: "left", lane: 0, range: [0, 2] }],
      series: [{ x: [0, 1, 2, 3, 4, 5, 6], y, axis: 0, slot: 0, dash: [], stairs }],
      legend: [],
    });
  const svg = figure([1, 1, N, 1, N, 1, 1]);
  assert.equal(svg.match(/<circle /g)?.length, 1);
  assert.equal(svg.match(/<path d="(M[^"]*)"/)![1].match(/M/g)!.length, 2, "two lines, none for the dot");
  // held stairs run on to the gap: that is a line, and needs no dot
  assert.doesNotMatch(figure([1, 1, N, 1, N, 1, 1], true), /<circle |NaN/);
  assert.equal(figure([N, N, N, 1, N, N, N]).match(/<circle /g)?.length, 1);
});

test("figureSvg: long, negative and power-of-ten labels stay inside the picture, off the units", () => {
  const W = 300;
  for (const [x, y] of [
    [
      [0, 100_000],
      [-123456, -123356],
    ],
    [
      [0, 1e6],
      [-1.5e-7, 1.5e-7],
    ],
  ] as [number, number][][]) {
    const svg = figureSvg(
      {
        x: { label: "t (s)", range: x },
        axes: [
          { unit: "m", side: "left", lane: 0, range: y },
          { unit: "V", side: "right", lane: 0, range: y },
        ],
        series: [{ x, y, axis: 0, slot: 0, dash: [] }],
        legend: [],
      },
      { width: W, height: 200 },
    );
    let labels = 0;
    for (const [, at, anchor, text] of svg.matchAll(
      /<text x="([\d.]+)" y="[\d.]+" text-anchor="(\w+)" fill="[^"]+">(-?[\d.]+(?:e[+-]?\d+)?)<\/text>/g,
    )) {
      // 10 px monospace: 6 px a character
      const w = text.length * 6;
      const from = Number(at) - (anchor === "end" ? w : anchor === "middle" ? w / 2 : 0);
      // 12 px at each side are the units', turned on their side
      assert.ok(from >= (anchor === "middle" ? 0 : 12), `${text} starts at ${from}`);
      assert.ok(from + w <= W - (anchor === "middle" ? 0 : 12), `${text} ends at ${from + w}`);
      labels++;
    }
    assert.ok(labels > 6, `${labels} labels`);
  }
});

test("figureSvg: neighbouring ticks never share a label", () => {
  const svg = figureSvg(
    {
      x: { label: "t (s)", range: [100_000, 100_010] },
      axes: [{ unit: "Pa", side: "left", lane: 0, range: [-123456.5, -123455.5] }],
      series: [],
      legend: [],
    },
    { width: 460, height: 240 },
  );
  const labels = [...svg.matchAll(/text-anchor="(?:end|middle)" fill="[^"]+">(-?[\d.]+(?:e[+-]?\d+)?)<\/text>/g)].map(
    (m) => m[1],
  );
  assert.ok(labels.length >= 5, labels.join(" "));
  assert.equal(new Set(labels).size, labels.length, labels.join(" "));
});

test("figureSvg: names that don't fit a row stand in more, and the picture is higher by them", () => {
  const names = ["revolute1.phi", "body.frame_a.R.w[1]", "body.frame_a.R.w[2]", "body.frame_a.R.w[3]", "damper.tau"];
  const fig = (count: number) => ({
    x: { label: "t (s)", range: [0, 4] as [number, number] },
    axes: [{ unit: "rad", side: "left" as const, lane: 0, range: [-1, 1] as [number, number] }],
    series: [],
    legend: names.slice(0, count).map((label, slot) => ({ label, unit: "rad", slot, dash: [] })),
  });
  const places = (svg: string) =>
    [...svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" fill="[^"]+">([^<]*) · rad<\/text>/g)].map(([, x, y, label]) => ({
      x: Number(x),
      y: Number(y),
      label,
    }));
  const size = (svg: string) => / height="(\d+)" viewBox="0 0 360 \1"/.exec(svg)?.[1];
  const one = figureSvg(fig(1), { width: 360, height: 300 });
  assert.equal(size(one), "300");
  const all = figureSvg(fig(5), { width: 360, height: 300 });
  const at = places(all);
  assert.deepEqual(
    at.map((p) => p.label),
    names,
    "every name is there, in order",
  );
  for (const p of at) assert.ok(p.x + (p.label.length + 6) * 6 <= 360, `${p.label} is inside the picture`);
  const rows = new Set(at.map((p) => p.y)).size;
  assert.ok(rows > 1);
  assert.equal(size(all), String(300 + (rows - 1) * 16), "a row at a time higher");
  // the plot and the first row stand where they stand with one name
  assert.equal(at[0].y, places(one)[0].y);
  assert.equal(all.match(/<clipPath id="lane0">[^\n]*/)?.[0], one.match(/<clipPath id="lane0">[^\n]*/)?.[0]);
  // a name longer than the row starts further left, and still inside
  const long = figureSvg(
    { ...fig(0), legend: [{ label: "x".repeat(48), unit: "", slot: 0, dash: [] }] },
    { width: 360, height: 300 },
  );
  const x = Number(/<text x="([\d.]+)" y="[\d.]+" fill="[^"]+">x{48}</.exec(long)?.[1]);
  assert.ok(x >= 18 && x + 48 * 6 <= 360, `starts at ${x}`);
});

test("resultsFigure: a caller takes the names and draws without them; px thins a long run", async () => {
  const run = await motorStep();
  const opts = { title: false as const, view: { signals: ["motor.w", "motor.i"] } };
  const fig = await resultsFigure(run, opts);
  assert.deepEqual(
    fig.legend.map((l) => `${l.label} · ${l.unit}`),
    ["Motor speed · rad/s", "Current · A"],
  );
  const svg = figureSvg({ ...fig, legend: [] }, { width: 360, height: 300 });
  assert.doesNotMatch(svg, /Motor speed|Current/);
  // the whole drawing is one call of the same
  assert.equal(figureSvg(fig, {}), await resultsSvg(run, opts));
  const thinned = await resultsFigure(run, { ...opts, px: 100 });
  assert.ok(thinned.series[0].x.length <= 3 * 100 + 4, `${thinned.series[0].x.length} points`);
  assert.ok(fig.series[0].x.length > thinned.series[0].x.length);
});

test("the picture: a set point without a unit on the speed's axis, its name with none; x–y too", async () => {
  const run = new LiveResults({
    results: {
      table: [{ id: "main", kind: "variable" }],
      signal: [
        { id: "t2", table: "main", name: "Time again", unit: "s" },
        { id: "set", table: "main", name: "Set point" },
        { id: "w", table: "main", name: "Speed", unit: "rad/s" },
      ],
    },
  });
  run.append("main", [
    [0, 0, 10, 0],
    [1, 1, 10, 8],
    [2, 2, 10, 10],
  ]);
  const fig = await resultsFigure(run, { view: { signals: ["set", "w"] } });
  assert.deepEqual(
    fig.axes.map((a) => a.unit),
    ["rad/s"],
  );
  // one range for both: the set point at the height the speed settles at
  assert.ok(fig.axes[0]!.range[0] < 0 && fig.axes[0]!.range[1] > 10, `${fig.axes[0]!.range}`);
  assert.deepEqual(
    fig.series.map((s) => s.axis),
    [0, 0],
  );
  assert.deepEqual(
    fig.legend.map((l) => [l.label, l.unit]),
    [
      ["Set point", ""],
      ["Speed", "rad/s"],
    ],
  );
  const xy = await resultsFigure(run, { view: { mode: "xy", signals: ["t2", "set", "w"] } });
  assert.deepEqual(
    xy.axes.map((a) => a.unit),
    ["rad/s"],
  );
  assert.deepEqual(
    xy.series.map((s) => s.axis),
    [0, 0],
  );
});
