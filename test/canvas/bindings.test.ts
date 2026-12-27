import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyOf, fits } from "../../src/canvas/bindings.ts";
import { matrixLiteral, parseMatrix, parseMatrixCells } from "../../src/values/matrix.ts";
import type { ParamDef, Variable } from "../../src/canvas/types.ts";

test("matrixLiteral turns JSON rows into MATLAB-style text and keeps a literal", () => {
  assert.equal(
    matrixLiteral([
      [1, 2],
      [3, 4],
    ]),
    "1 2; 3 4",
  );
  assert.equal(matrixLiteral("[[1,2],[3,4]]"), "1 2; 3 4");
  assert.equal(matrixLiteral([1, 2, 3]), "1 2 3");
  assert.equal(matrixLiteral("1 0; 0 1"), "1 0; 0 1");
});

test("parseMatrix checks syntax and reports rows and columns", () => {
  assert.deepEqual(parseMatrix("1 2; 3 4"), { rows: 2, cols: 2 });
  assert.deepEqual(parseMatrix("[[1, 2], [3, 4]]"), { rows: 2, cols: 2 });
  assert.deepEqual(parseMatrix("1, 2\n3, 4"), { rows: 2, cols: 2 });
  assert.deepEqual(parseMatrix(""), { rows: 0, cols: 0 });
  assert.deepEqual(parseMatrix("[]"), { rows: 0, cols: 0 });
  // a row is counted from 1, as a person does; an empty line is no row
  assert.match((parseMatrix("1 2; 3") as { error: string }).error, /row 2 has 1 columns, expected 2/);
  assert.match((parseMatrix("1 2\n\n3 4\n5 6 7") as { error: string }).error, /row 3 has 3 columns, expected 2/);
  assert.match((parseMatrix("1 x") as { error: string }).error, /"x" is not a finite number/);
  assert.match((parseMatrix("[1 2") as { error: string }).error, /unclosed "\["/);
  assert.deepEqual(parseMatrixCells("1 2; 3 4"), {
    rows: 2,
    cols: 2,
    cells: [
      [1, 2],
      [3, 4],
    ],
  });
  assert.deepEqual(parseMatrixCells("[[1.5, -2], [3e1, 4]]"), {
    rows: 2,
    cols: 2,
    cells: [
      [1.5, -2],
      [30, 4],
    ],
  });
});

const A: Variable = { name: "A", type: "matrix", value: "1 2; 3 4", source: "mx" };
const note: Variable = { name: "note", type: "text", value: "hello" };

test("a matrix fits a matrix param, not text, number or file; text does not fit matrix", () => {
  assert.equal(fits(A, { id: "values", type: "matrix" } as ParamDef), true);
  assert.equal(fits(A, { id: "values", type: "text" } as ParamDef), false);
  assert.equal(fits(A, { id: "gain", type: "number" } as ParamDef), false);
  assert.equal(fits(A, { id: "path", type: "file" } as ParamDef), false);
  assert.equal(fits(note, { id: "values", type: "matrix" } as ParamDef), false);
  assert.equal(emptyOf("matrix"), "1 0; 0 1");
});

test("a matrix param is its rows; a caption shows its shape, its hover at most 8×8 short numbers", async () => {
  const { matrixOf, matrixPeek } = await import("../../src/values/matrix.ts");
  assert.deepEqual(matrixOf("[1 2; 3 4]"), [
    [1, 2],
    [3, 4],
  ]);
  assert.deepEqual(
    matrixOf([
      [1, 2],
      [3, 4],
    ]),
    [
      [1, 2],
      [3, 4],
    ],
  );
  for (const one of [5, "5", "[5]", "hello", "a b", { var: "K" }])
    assert.equal(matrixOf(one), undefined, JSON.stringify(one));
  assert.deepEqual(
    matrixPeek([
      [0.123456, -2],
      [1234567, 1e-9],
    ]),
    [
      ["0.1235", "−2"],
      ["1.2e6", "1.0e−9"],
    ],
  );
  const big = Array.from({ length: 10 }, (_, i) => Array.from({ length: 12 }, (_, j) => i * 12 + j));
  const peek = matrixPeek(big);
  assert.equal(peek.length, 8);
  assert.ok(peek.every((r) => r.length === 8));
  assert.deepEqual(peek[0], ["0", "1", "2", "3", "4", "5", "6", "…"]);
  assert.deepEqual(peek[7], ["⋮", "⋮", "⋮", "⋮", "⋮", "⋮", "⋮", "⋱"]);
  assert.equal(
    matrixPeek([
      [1, 2],
      [3, 4],
    ]).length,
    2,
    "a small one whole",
  );
});
