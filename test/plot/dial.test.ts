// The numbers of the Board's controls and dials (dial.ts): what a control can send, how a value is written, the ticks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { barStart, dialScale, dialText, endedScale, fraction, nudged, onGrid } from "../../src/plot/dial.ts";

test("a control sends values on its step, inside its range", () => {
  const any = { from: 0, to: 10 };
  assert.deepEqual(
    [6.973, 11, -1].map((v) => onGrid(v, any)),
    [7, 10, 0],
  );
  assert.equal(onGrid(7.3, { ...any, step: 0.5 }), 7.5);
  assert.equal(onGrid(10, { ...any, step: 3 }), 9, "no step past the end");
  assert.equal(onGrid(1.4, { from: 0.5, to: 4, step: 1 }), 1.5, "counted from the start");
  assert.equal(onGrid(3.2, { from: 10, to: 0, step: 1 }), 3, "a range can run down");
  // any: an end is itself, however many decimals it has
  assert.equal(onGrid(2, { from: 0.005, to: 1.0055 }), 1.0055);
});

test("an arrow moves a step, else about a hundredth of the range", () => {
  assert.equal(nudged(7, 1, { from: 0, to: 10 }), 7.1);
  assert.equal(nudged(7, 10, { from: 0, to: 10 }), 8);
  assert.equal(nudged(0, 1, { from: -2, to: 2 }), 0.04);
  assert.equal(nudged(100, -1, { from: 0, to: 360 }), 96);
  assert.equal(nudged(0.2, 1, { from: 0, to: 1, step: 0.1 }), 0.3);
  assert.equal(nudged(5, 1, { from: 10, to: 0 }), 4.9, "towards the end");
});

test("a value is never written as another number", () => {
  assert.deepEqual([9.6, -0.25, 0, 0.00001234, 8.43718232].map(dialText), [
    "9.6",
    "−0.25",
    "0",
    "0.00001234",
    "8.4372",
  ]);
  assert.deepEqual([Number.NaN, -Infinity].map(dialText), ["NaN", "−∞"]);
});

test("a scale's ticks are round ones, labelled as they are", () => {
  const labels = (from: number, to: number, count = 5) => dialScale(from, to, count, 300).major.map((m) => m.label);
  assert.deepEqual(labels(0, 10), ["0", "5", "10"]);
  assert.deepEqual(labels(-12, 12), ["−10", "0", "10"]);
  assert.deepEqual(labels(0, 12, 7), ["0", "2", "4", "6", "8", "10", "12"]);
  assert.deepEqual(labels(9.6, 10.4, 7), ["9.6", "9.8", "10", "10.2", "10.4"], "9.6 is not 10");
  const { major, minor } = dialScale(10, 0, 5, 300);
  assert.deepEqual(major, [
    { at: 1, label: "0" },
    { at: 0.5, label: "5" },
    { at: 0, label: "10" },
  ]);
  assert.equal(minor.length, 11);
  assert.deepEqual([fraction(15, 0, 10), fraction(5, 5, 5)], [1, 0]);
  assert.deepEqual([barStart(-2, 2), barStart(2, -2), barStart(10, 20), barStart(-20, -10)], [0, 0, 10, -20]);
});

test("a straight scale names both its ends, and a round tick too close to one gives way", () => {
  const labels = (from: number, to: number, count: number, width: number) =>
    endedScale(from, to, count, width).major.map((m) => m.label);
  assert.deepEqual(labels(-12, 12, 5, 308), ["−12", "0", "12"], "no −10 beside −12");
  assert.deepEqual(labels(-12, 12, 9, 490), ["−12", "−10", "−5", "0", "5", "10", "12"], "where there is room");
  assert.deepEqual(labels(0, 10, 5, 308), ["0", "5", "10"]);
  assert.deepEqual(labels(0, 12, 3, 126), ["0", "12"]);
  assert.deepEqual(labels(0.5, 9.75, 5, 308), ["0.5", "5", "9.75"]);
  assert.deepEqual(
    endedScale(12, -12, 5, 308).major.map((m) => [m.at, m.label]),
    [
      [0, "12"],
      [0.5, "0"],
      [1, "−12"],
    ],
  );
});
