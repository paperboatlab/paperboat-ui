// Axis ticks (src/plot/ticks.ts): 1, 2 or 5 times a power of ten, about as many as asked, and labels kept short.
import assert from "node:assert/strict";
import { test } from "node:test";
import { formatCoord, readCoord } from "../../src/plot/core/interact.ts";
import { fewTicks, localTick, niceTicks, spacedTicks, tickLabels, tickSpace, tickText } from "../../src/plot/ticks.ts";

test("ticks step by 1, 2 or 5 times a power of ten, inside the range", () => {
  for (const [min, max, count, ticks] of [
    [0, 10, 6, [0, 2, 4, 6, 8, 10]],
    [0, 1, 6, [0, 0.2, 0.4, 0.6, 0.8, 1]],
    [0.1, 0.35, 6, [0.1, 0.15, 0.2, 0.25, 0.3, 0.35]],
    [-3, 7, 6, [-2, 0, 2, 4, 6]],
    [0, 100, 3, [0, 50, 100]],
    [0, 1e6, 6, [0, 2e5, 4e5, 6e5, 8e5, 1e6]],
    [-0.001, 0.001, 6, [-0.001, -0.0005, 0, 0.0005, 0.001]],
  ] as const)
    assert.deepEqual(niceTicks(min, max, count), ticks, `${min} to ${max}, about ${count}`);
});

test("a range given backwards, a range of one value, and one that isn't a number", () => {
  assert.deepEqual(niceTicks(10, 0), niceTicks(0, 10));
  assert.deepEqual(niceTicks(5, 5), [5]);
  assert.deepEqual(niceTicks(Number.NaN, 1), []);
  assert.deepEqual(niceTicks(0, Number.POSITIVE_INFINITY), []);
});

test("no rounding dust: a tick is the number it reads, and zero is zero", () => {
  for (const t of niceTicks(0.1, 0.7, 7)) assert.equal(t, Number(t.toPrecision(12)));
  assert.ok(niceTicks(-0.3, 0.3, 7).some((t) => Object.is(t, 0)));
});

test("labels: plain from 0.001 up to 99999, else as a power of ten with four figures", () => {
  for (const [value, label] of [
    [0, "0"],
    [1, "1"],
    [-2.5, "-2.5"],
    [1 / 3, "0.333333"],
    [-0.001, "-0.001"],
    [99999, "99999"],
    [1e5, "1e+5"],
    [123456, "1.235e+5"],
    [0.0001234, "1.234e-4"],
    [Number.NaN, ""],
  ] as const)
    assert.equal(tickText(value), label, String(value));
});

test("neighbouring ticks never share a label: they get the digits that tell them apart", () => {
  const of = (min: number, max: number, count: number) => tickLabels(niceTicks(min, max, count), tickText);
  assert.deepEqual(of(-123456.5, -123455.5, 3), ["-1.234565e+5", "-1.23456e+5", "-1.234555e+5"]);
  assert.deepEqual(tickLabels([100_000, 100_002.5, 100_005, 100_007.5, 100_010], tickText), [
    "1e+5",
    "1.000025e+5",
    "1.00005e+5",
    "1.000075e+5",
    "1.0001e+5",
  ]);
  // labels that differ as they are stay as they are
  assert.deepEqual(of(0, 3, 4), ["0", "1", "2", "3"]);
  assert.deepEqual(of(0, 1e6, 6), ["0", "2e+5", "4e+5", "6e+5", "8e+5", "1e+6"]);
  assert.deepEqual(tickLabels([0, 1 / 3, 2 / 3], tickText), ["0", "0.333333", "0.666667"]);
  // a lone tick says itself, not a rounding of it
  assert.deepEqual(tickLabels([-123456], tickText), ["-1.23456e+5"]);
  // a log axis's unlabelled ticks have none
  assert.deepEqual(tickLabels([1, null, 10], tickText), ["1", "", "10"]);
  // any narrow range of large values, down to where the plot no longer zooms
  for (const at of [99_999, 101_325, -123_456, 1.7e9, -3.0512, 0.000_123_4])
    for (let width = Math.abs(at) * 0.1; width > Math.abs(at) * 2e-12; width /= 7.3)
      for (const count of [3, 8]) {
        const ticks = niceTicks(at, at + width, count);
        for (const format of [tickText, localTick]) {
          const labels = tickLabels(ticks, format);
          assert.equal(new Set(labels).size, ticks.length, `${at} + ${width}: ${labels.join(" ")}`);
        }
      }
});

test("longer labels get fewer ticks where they would run into each other, and others don't", () => {
  assert.deepEqual(spacedTicks(0, 1e6, 8, 100, tickText), niceTicks(0, 1e6, 8));
  assert.ok(spacedTicks(100_000, 100_010, 8, 200, tickText).length < niceTicks(100_000, 100_010, 8).length);
  assert.equal(tickSpace(0, 10, 500, 64, tickText), 64);
  assert.ok(tickSpace(100_000, 100_010, 500, 64, tickText) > 64);
});

test("a readout beside a narrow axis keeps the digits its points differ by", () => {
  assert.equal(readCoord(-123456.25, 1), "-1.2345625e+5");
  assert.equal(readCoord(100_005.5, 10), "1.000055e+5");
  assert.equal(readCoord(3.05123, 0.0004), "3.051230");
  // as formatCoord wrote it where the axis is wide
  for (const [x, span] of [
    [2.5, 10],
    [0.25, 0.5],
    [123_456, 1e6],
    [0.0001234, 1],
    [0, 4],
  ])
    assert.equal(readCoord(x, span), formatCoord(x), String(x));
  assert.equal(readCoord(null, 1), "–");
});

test("fewTicks: at most three, apart, through 0", () => {
  // 48 px for -0.6 to 1.7
  const at = (v: number) => ((v + 0.6) / 2.3) * 48;
  assert.deepEqual(fewTicks([-0.5, 0, 0.5, 1, 1.5], at), [0, 1]);
  assert.deepEqual(
    fewTicks([0, 10, 20], (v) => v * 3),
    [0, 10, 20],
  );
  assert.deepEqual(
    fewTicks([0, 10, 20], (v) => v),
    [0, 20],
  );
  assert.deepEqual(
    fewTicks([0, 1, 2], (v) => v),
    [0],
  );
  assert.deepEqual(fewTicks([], at), []);
});
