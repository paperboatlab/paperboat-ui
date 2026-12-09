// Numbers and sizes as every app writes them (paperboat-ui#166): a true minus, short numbers, byte sizes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { formatBytes, formatNumber, minus, MINUS } from "../src/values/format.ts";
import { runtimeLine } from "../src/runtimes/runtimes.ts";
import { valueText } from "../src/values/variables.ts";
import { matrixPeek } from "../src/values/matrix.ts";
import { graphValue } from "../src/plot/readout.ts";

test("a number's minus becomes the true minus (U+2212), the exponent's too; other hyphens stay", () => {
  assert.equal(MINUS, "\u2212");
  assert.equal(minus("-1.5e-3"), "−1.5e−3");
  assert.equal(minus("-1, -2"), "−1, −2");
  assert.equal(minus("[-0.5; -.25]"), "[−0.5; −.25]");
  assert.equal(minus("x -2.00  y -3.10"), "x −2.00  y −3.10");
  assert.equal(minus("3"), "3");
  // a Display's text that isn't a number (Simplicial's string blocks) reads as written
  assert.equal(minus("2026-12-06"), "2026-12-06");
  assert.equal(minus("pump-1"), "pump-1");
  assert.equal(minus("e-1"), "e-1");
  assert.equal(minus("a - b"), "a - b");
});

test("a graph's readout: every minus true, one channel or several", () => {
  const ch = (v: number, label = "x") => ({ label, buf: { values: [v] } }) as never;
  assert.equal(graphValue([ch(-1.5e-7)]), "−0.000");
  assert.equal(graphValue([ch(-2, "x"), ch(-3.1, "y")]), "x −2.00  y −3.10");
});

test("a number to so many significant digits, its trailing zeros gone, with a true minus", () => {
  assert.equal(formatNumber(-0.5), "−0.5");
  assert.equal(formatNumber(1234.5678), "1235");
  assert.equal(formatNumber(3.14159265, 6), "3.14159");
  assert.equal(formatNumber(2), "2");
  assert.equal(formatNumber(-1.23456e-9), "−1.235e−9");
  assert.equal(formatNumber(0), "0");
  assert.equal(formatNumber(NaN), "NaN");
  assert.equal(formatNumber(-Infinity), "−∞");
  assert.equal(formatNumber(Infinity), "∞");
});

test("a byte size in decimal SI steps: B, kB, MB, GB; one decimal under ten", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(999), "999 B");
  assert.equal(formatBytes(1500), "1.5 kB");
  assert.equal(formatBytes(20e3), "20 kB");
  assert.equal(formatBytes(3e6), "3 MB");
  assert.equal(formatBytes(310e6), "310 MB");
  assert.equal(formatBytes(1.2e9), "1.2 GB");
  assert.equal(formatBytes(40e9), "40 GB");
  assert.equal(formatBytes(-1), "–", "an unknown size");
});

test("the kit's own copies write the same", () => {
  assert.equal(runtimeLine({ id: "a", name: "a", lang: "julia", state: "idle", memory: 1.2e9 }), "session · 1.2 GB");
  assert.equal(valueText(-0.000123456789), "−0.000123457");
  assert.deepEqual(
    matrixPeek([
      [-1, 2],
      [3, -4e-7],
    ]),
    [
      ["−1", "2"],
      ["3", "−4.0e−7"],
    ],
  );
});
