// Plot2D's axes and scales (src/plot/plot2d/axes.ts), and when it has a legend (plot2d/legend.ts): the numbers it
// gives uPlot, apart from the figure.
import assert from "node:assert/strict";
import { test } from "node:test";
import type uPlot from "uplot";
import {
  autoRange,
  fmtTick,
  formatLogTick,
  logRange,
  logTicks,
  plotAxes,
  plotScales,
  tickGutterWidth,
} from "../../src/plot/plot2d/axes.ts";
import { heldWidth, textWidth } from "../../src/plot/core/gutter.ts";
import {
  choosesCorner,
  covered,
  emptiestCorner,
  legendCorner,
  legendShown,
  type PlotPixels,
} from "../../src/plot/plot2d/legend.ts";
import type { PlotAxes, ViewLimitsRef } from "../../src/plot/plot2d/types.ts";

const u = {} as uPlot;
const home = (): { current: ViewLimitsRef } => ({ current: { x: null, y: null, y2: null } });
const ink = { axis: "#444", frame: "#ccc", grid: () => "#eee" };

test("a range: a flat one opens by a tenth (or 1), a log one by a factor, and nothing finite is 0 to 1", () => {
  assert.deepEqual(autoRange(u, 2, 5), [2, 5]);
  assert.deepEqual(autoRange(u, 10, 10), [9, 11]);
  assert.deepEqual(autoRange(u, 0, 0), [-1, 1]);
  assert.deepEqual(autoRange(u, Number.NaN, 1), [0, 1]);
  assert.deepEqual(logRange(u, 1, 100), [1 / 1.1, 110.00000000000001]);
  assert.deepEqual(logRange(u, 5, 5), [0.5, 50]);
  assert.deepEqual(logRange(u, 0, 10), [1e-6, 1]);
});

test("log ticks are the powers of ten inside the range, labelled 10^n", () => {
  assert.deepEqual(logTicks(0.5, 2000), [1, 10, 100, 1000]);
  assert.deepEqual(logTicks(2, 9), []);
  assert.deepEqual(logTicks(0, 10), []);
  assert.deepEqual([1, 10, 0.01].map(formatLogTick), ["1", "10^1", "10^-2"]);
});

test("a tick label is short: six figures, or an exponent when very large or small", () => {
  assert.deepEqual([0, 1.5, 0.1 + 0.2, 12345, 123456, 0.0001234, -2e-7, Number.NaN].map(fmtTick), [
    "0",
    "1.5",
    "0.3",
    "12345",
    "1.23e+5",
    "1.23e-4",
    "-2e-7",
    "",
  ]);
});

test("the y gutter fits its widest label, from 28 to 48 px", () => {
  assert.equal(tickGutterWidth(), 38);
  assert.equal(tickGutterWidth([0, 1]), 28);
  assert.equal(tickGutterWidth(undefined, ["very long label"]), 48);
  assert.equal(tickGutterWidth(undefined, undefined, [-1000, 1000]), 43);
});

test("the axes: x below, y on its side, y2 on the other with no grid; the figure's ticks only at Home", () => {
  const axes: PlotAxes = { xticks: [0, 5, 10], xticklabels: ["zero", "five", "ten"], ySide: "right" };
  const view = home();
  const [x, y, y2] = plotAxes(axes, view, true, ink);
  assert.deepEqual([x.side, y.side, y2.side], [2, 1, 3]);
  assert.deepEqual(y2.grid, { show: false });
  const splits = x.splits as (u: uPlot, i: number, min: number, max: number) => number[];
  const values = x.values as (u: uPlot, s: number[]) => string[];
  assert.deepEqual(splits(u, 0, 0, 10), [0, 5, 10]);
  assert.deepEqual(values(u, [0, 5, 10]), ["zero", "five", "ten"]);
  view.current.x = [2, 4];
  assert.deepEqual(splits(u, 0, 2, 4), [2, 2.5, 3, 3.5, 4], "zoomed in: nice ticks");
  assert.deepEqual(values(u, [2, 2.5]), ["2", "2.5"]);
  assert.equal(plotAxes(axes, view, false, ink).length, 2, "no y2 axis without one");
  const log = plotAxes({ xscale: "log" }, home(), false, ink)[0];
  assert.deepEqual((log.splits as typeof splits)(u, 0, 1, 1000), [1, 10, 100, 1000]);
  assert.deepEqual((log.values as typeof values)(u, [1, 10]), ["1", "10^1"]);
});

test("a scale's range: the user's view, else the figure's limits, else the data with the layers", () => {
  const view = home();
  const bounds = { current: { primary: { x: [0, 20] as [number, number], y: null }, secondary: { y: null } } };
  const scales = plotScales({ ylim: [-1, 1] }, view, bounds, true, true);
  const range = (k: string) => scales[k].range as (u: uPlot, min: number, max: number) => [number, number];
  assert.deepEqual(range("x")(u, 5, 10), [0, 20], "the layer's extent widens the data's");
  assert.deepEqual(range("y")(u, -5, 5), [-1, 1], "the figure's ylim");
  assert.deepEqual(range("y2")(u, 3, 7), [3, 7], "the data's");
  view.current.y = [0, 0.5];
  assert.deepEqual(range("y")(u, -5, 5), [0, 0.5], "the user's view over the figure's");
  assert.equal(plotScales({}, view, bounds, false, true).y2, undefined);
  const log = plotScales({ yscale: "log", yreversed: true }, home(), bounds, false, true).y;
  assert.equal(log.distr, 3);
  assert.equal(log.dir, -1);
});

test("a legend: the figure's own entries, or labels with something drawn, unless turned off", () => {
  assert.equal(legendShown(undefined, ["a", ""], 2, []), true);
  assert.equal(legendShown(undefined, ["", ""], 2, []), false);
  assert.equal(legendShown({ legend: { show: false } }, ["a"], 1, []), false);
  assert.equal(legendShown(undefined, [], 0, [{ kind: "lines", x: [0], y: [0], label: "level" }]), true);
  assert.equal(legendShown({ legend: { entries: [{ label: "x" }] } }, [], 0, []), true);
  assert.equal(legendShown({ legend: { show: true } }, [""], 1, []), false, "asked for, but nothing to name");
  assert.deepEqual(["SouthEast", "lt", "best", undefined, "nowhere"].map(legendCorner), ["se", "nw", "ne", "ne", "ne"]);
});

test("a held width grows at once and shrinks only past its slack, so a live run's frame holds still", () => {
  const h = heldWidth(18);
  assert.deepEqual(
    [44, 50, 44, 50, 32, 31].map((w) => h.of(w)),
    [44, 50, 50, 50, 50, 31],
  );
  h.reset();
  assert.equal(h.of(20), 20);
  // a character is 6 px here; a label of two lines is its wider one
  const ctx = { save() {}, restore() {}, measureText: (s: string) => ({ width: 6 * s.length }) };
  assert.equal(textWidth(ctx as unknown as CanvasRenderingContext2D, "11px mono", ["3", null, "-1.5\nV", ""]), 24);
});

test("a legend with no place: the corner that covers the least, the one it has while none covers less", () => {
  assert.deepEqual([undefined, "best", "Best", "northeast", "lt"].map(choosesCorner), [true, true, true, false, false]);
  // a plot of 100 by 100 pixels, values drawn where they say (y down), a box of 10 by 10 in each corner
  const at: PlotPixels = { x: (v) => v, y: (v) => v, width: 100, height: 100, xRange: [0, 100] };
  const boxes = [
    [90, 0],
    [0, 0],
    [90, 90],
    [0, 90],
  ].map(([left, top]) => ({ left, top, right: left + 10, bottom: top + 10 }));
  const count = (curves: Parameters<typeof covered>[2], layers: Parameters<typeof covered>[3] = []) =>
    covered(boxes, at, curves, layers);
  // a line across two corners with no sample in either; the dots alone cover nothing of them
  const across = { x: [-10, 110], y: [110, -10], label: "a" };
  assert.deepEqual(count([across]), [1, 0, 0, 1]);
  assert.deepEqual(count([{ ...across, mode: "scatter" }]), [0, 0, 0, 0]);
  assert.deepEqual(count([{ x: [95, 96, Number.NaN], y: [95, 96, 5], label: "a", mode: "scatter" }]), [0, 0, 2, 0]);
  // a line that passes a box by, though the rectangle around it holds the box
  assert.deepEqual(count([{ x: [50, 100], y: [0, 50], label: "a" }]), [0, 0, 0, 0]);
  // a bar fills what it spans; a level line by the plot's width crosses both corners it runs through
  assert.deepEqual(count([], [{ kind: "barplot", x0: [0], x1: [5], y0: [100], y1: [0] }]), [0, 1, 0, 1]);
  assert.deepEqual(count([], [{ kind: "hlines", values: [5], min: [0], max: [1] }]), [1, 1, 0, 0]);
  assert.deepEqual(
    [
      emptiestCorner([1, 0, 0, 1], "ne"),
      emptiestCorner([1, 0, 0, 1], "se"),
      emptiestCorner([0, 0, 0, 0], "sw"),
      emptiestCorner([3, 2, 1, 2], "ne"),
    ],
    ["nw", "se", "sw", "se"],
  );
});
