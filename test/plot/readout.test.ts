import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { formatText } from "../../src/board/text.ts";
import { polynomial } from "../../src/canvas/poly.ts";
import { SHOWN, graphValue, readout, smallGrid } from "../../src/plot/readout.ts";

test("a Display reads out numbers and text as they are", () => {
  assert.deepEqual(readout(2.5), { type: "scalar", values: "2.5" });
  assert.deepEqual(
    readout(1 / 3),
    { type: "scalar", values: "0.3333", exact: "0.3333333333333333" },
    "in full on hover",
  );
  assert.equal(readout(12345.678901).values, "12345.6789");
  assert.deepEqual(readout("hello"), { values: "hello" });
  assert.deepEqual(readout(undefined), { values: "–" });
});

test("a vector shows its size and values, with labels when it has them", () => {
  assert.deepEqual(readout([1, 2.5, 3]), { dims: "3", type: "vector", values: "1, 2.5, 3" });
  assert.deepEqual(readout([1, 2], "x: 1.0000 m, v: 2.0000 m/s"), {
    dims: "2",
    type: "vector",
    values: "x: 1.0000 m, v: 2.0000 m/s",
  });
  assert.deepEqual(readout([]), { dims: "0", type: "vector", values: "" });
});

test("a long vector shows its first values and its full size", () => {
  const { dims, values } = readout(Array.from({ length: 100 }, (_, i) => i / 10));
  assert.equal(dims, "100");
  assert.equal(values, "0, 0.1, 0.2, 0.3, 0.4, 0.5, …");
  assert.equal(values.split(",").length, SHOWN + 1);
});

test("a bigger card lists more of a long vector", () => {
  const long = Array.from({ length: 100 }, (_, i) => i);
  assert.equal(readout(long, undefined, "large").values.split(",").length, 17);
  assert.equal(readout(long, undefined, "xlarge").values.split(",").length, 33);
});

test("a matrix reads its corner as rows, and a one-line preview of its first values", () => {
  assert.deepEqual(readout("2 × 2 matrix: 0, 1; -2, -3"), {
    dims: "2 × 2",
    type: "matrix",
    values: "0, 1, -2, -3",
    grid: {
      rows: [
        ["0", "1"],
        ["-2", "-3"],
      ],
      moreColumns: false,
      moreRows: false,
    },
  });
  const big = readout("1000 × 1000 matrix: 1, 2, …; 3, 4, …; …");
  assert.equal(big.dims, "1000 × 1000");
  assert.equal(big.values, "1, 2, 3, 4, …");
  assert.deepEqual(big.grid, {
    rows: [
      ["1", "2"],
      ["3", "4"],
    ],
    moreColumns: true,
    moreRows: true,
  });
});

test("a point list keeps its size and shown values", () => {
  assert.deepEqual(readout("5 points: (0, 1), (1, 2), …"), { dims: "5", type: "points", values: "(0, 1), (1, 2), …" });
  assert.deepEqual(readout("1 point: (0, 1)"), { dims: "1", type: "points", values: "(0, 1)" });
});

test("the Graph's caption: one value with its unit, or each channel's", () => {
  const ch = (label: string, values: number[], unit?: string) => ({
    id: label,
    label,
    unit,
    buf: { times: values.map((_, i) => i), values },
  });
  assert.equal(graphValue([ch("x", [1, -0.25], "m")]), "−0.250 m");
  assert.equal(graphValue([ch("x", [2])], false, "s"), "2.000 s");
  assert.equal(graphValue([ch("x", [1, 2]), ch("v", [-1])]), "x 2.00  v −1.00");
  assert.equal(graphValue([ch("x", [])], true), "–");
  assert.equal(graphValue([], false), undefined);
});

test("the instruments' faces use only design tokens", () => {
  const css = fs.readFileSync(fileURLToPath(new URL("../../src/plot/instrumentFaces.css", import.meta.url)), "utf8");
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i, "no raw hex");
  assert.doesNotMatch(css, /var\(--signal\)/, "the accent, never the retired --signal");
  assert.match(css, /var\(--accent\)/);
  assert.match(css, /var\(--danger\)/);
});

test("a small number is never read as 0", () => {
  assert.equal(readout(1e-5).values, "0.00001");
  assert.equal(readout(-1.23456e-9).values, "-1.235e-9");
  assert.equal(readout([1e-5, 2]).values, "0.00001, 2");
  assert.equal(formatText("{leak}", { leak: 1e-5 })[0]["value" as never], "0.00001");
  assert.equal(polynomial("0.00001 1"), "0.00001s + 1");
});

test("a small matrix fits a small card whole or not at all, in smaller letters where it must", () => {
  const grid = (text: string) => readout(text).grid!;
  const eye = grid("2 × 2 matrix: 1, 0; 0, 1");
  assert.equal(smallGrid(eye, 120), 12);
  const wide = grid("2 × 2 matrix: -12.3456, 0; 0, -1.2345");
  assert.deepEqual([smallGrid(wide, 160), smallGrid(wide, 132), smallGrid(wide, 90)], [12, 10, 0]);
  assert.equal(smallGrid(eye, 0), 0, "not measured yet");
  assert.equal(smallGrid(grid("5 × 1 matrix: 1; 2; 3; 4; 5"), 400), 0);
  assert.equal(smallGrid(grid("9 × 9 matrix: 1, 2, …; 3, 4, …; …"), 400), 0);
});
