// Axis ticks (src/plot/ticks.ts): 1, 2 or 5 times a power of ten, about as many as asked, and labels kept short.
import assert from "node:assert/strict";
import { test } from "node:test";
import { formatTick, niceTicks } from "../../src/plot/ticks.ts";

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
    assert.equal(formatTick(value), label, String(value));
});
