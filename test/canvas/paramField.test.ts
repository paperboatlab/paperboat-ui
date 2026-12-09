import assert from "node:assert/strict";
import { test } from "node:test";
import { hintsFor, nameAt, paramText, parseMatrixParam, parseParam, suggestVars } from "../../src/canvas/bindings.ts";

test("a param's text is a number, a variable or a formula", () => {
  const names = ["kp", "mass"];
  assert.equal(parseParam(" 2.5 ", names), 2.5);
  assert.equal(parseParam("-1e-3", names), -0.001);
  assert.deepEqual(parseParam("kp", names), { var: "kp" });
  assert.deepEqual(parseParam("kp / 5", names), { expr: "kp / 5" });
  assert.deepEqual(
    parseParam("kd", names),
    { expr: "kd" },
    "an unknown name is a formula: the station says what is wrong",
  );
  assert.equal(parseParam("  ", names), undefined);
  assert.deepEqual(
    [paramText(3), paramText({ var: "kp" }), paramText({ expr: "kp/5" }), paramText(undefined)],
    ["3", "kp", "kp/5", ""],
  );
});

test("the name before the caret is what suggestions match", () => {
  assert.deepEqual(nameAt("2*ka", 4), { from: 2, word: "ka" });
  assert.deepEqual(nameAt("ka + 1", 2), { from: 0, word: "ka" });
  assert.equal(nameAt("1e", 2), null, "an exponent is no name");
  assert.equal(nameAt("m.x", 3), null, "after a dot");
  assert.equal(nameAt("2 + ", 4), null);
});

test("suggestions: names that start with the word first, then those containing it", () => {
  const vars = [{ name: "gain_k" }, { name: "kp" }, { name: "Kd" }, { name: "mass" }];
  assert.deepEqual(
    suggestVars(vars, "k").map((v) => v.name),
    ["kp", "Kd", "gain_k"],
  );
  assert.deepEqual(suggestVars(vars, "zz"), []);
});

test("a matrix param takes a matrix variable's name, else its rows as typed (never a formula)", () => {
  assert.deepEqual(parseMatrixParam(" A ", ["A", "kp"]), { var: "A" });
  assert.equal(parseMatrixParam("1 2; 3 4", ["A"]), "1 2; 3 4");
  assert.equal(parseMatrixParam("B", ["A"]), "B", "an unknown name stays text: the station says what is wrong");
});

test("a param lists the variables that fit it: numbers and booleans for a number, matrices for a matrix, all for a name", () => {
  const vars = [
    { name: "kp", type: "number", value: "4", of: "number" },
    { name: "on", type: "boolean", value: "true", of: "boolean" },
    { name: "A", type: "matrix 2×2", value: "1 2; 3 4", of: "matrix" },
    { name: "label", type: "text", value: "hi", of: "text" },
    { name: "old", type: "number", value: "1" }, // an app that doesn't say: offered everywhere
  ];
  assert.deepEqual(
    hintsFor(vars, "number").map((v) => v.name),
    ["kp", "on", "old"],
  );
  assert.deepEqual(
    hintsFor(vars, "matrix").map((v) => v.name),
    ["A", "old"],
  );
  assert.deepEqual(
    hintsFor(vars, "variable").map((v) => v.name),
    ["kp", "on", "A", "label", "old"],
  );
});
