// The plots' shared core (src/plot/core/): the keys every plot reads the same, and linked x.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isDrawable, LEAST_X } from "../../src/scope/interact.ts";
import { zoomRangeAround } from "../../src/plot/core/interact.ts";
import { plotKey } from "../../src/plot/core/keys.ts";
import { PlotLink } from "../../src/plot/core/link.ts";

test("the plot's keys: Z, C, G, A or Home, Escape; never with Ctrl, Alt or in a field", () => {
  assert.equal(plotKey({ key: "z" }), "zoom");
  assert.equal(plotKey({ key: "Z" }), "zoom");
  assert.equal(plotKey({ key: "c" }), "cursors");
  assert.equal(plotKey({ key: "g" }), "grid");
  assert.equal(plotKey({ key: "a" }), "home");
  assert.equal(plotKey({ key: "Home" }), "home");
  assert.equal(plotKey({ key: "Escape" }), "escape");
  assert.equal(plotKey({ key: "f" }), "freeze");
  assert.equal(plotKey({ key: "t" }), "trigger");
  assert.equal(plotKey({ key: "x" }), null);
  assert.equal(plotKey({ key: "a", ctrlKey: true }), null, "Ctrl A selects all");
  assert.equal(plotKey({ key: "c", metaKey: true }), null, "Ctrl C copies");
  assert.equal(plotKey({ key: "z", altKey: true }), null);
  const field = { closest: (sel: string) => (sel.includes("input") ? {} : null) } as unknown as EventTarget;
  assert.equal(plotKey({ key: "c", target: field }), null, "a key typed in a field is the field's");
});

test("linked x: a span set by one plot reaches the others, not itself; Home is null", () => {
  const link = new PlotLink();
  const a = {},
    b = {};
  const got: [string, unknown][] = [];
  const offA = link.listen((x, from) => from !== a && got.push(["a", x]));
  link.listen((x, from) => from !== b && got.push(["b", x]));
  link.set([1, 2], a);
  assert.deepEqual(got, [["b", [1, 2]]]);
  assert.deepEqual(link.x, [1, 2]);
  link.set([1, 2], b); // the same span: nobody is told again
  assert.equal(got.length, 1);
  link.set(null, b);
  assert.deepEqual(got.at(-1), ["a", null]);
  offA();
  link.set([3, 4], b);
  assert.equal(got.length, 2, "a stopped listening");
});

test("a zoom in stops at the closest range the plot can draw, at any place, and a zoom out leaves it", () => {
  for (const at of [0, 2, 1e6]) {
    let r: [number, number] = [at - 1, at + 1];
    for (let i = 0; i < 500; i++) r = zoomRangeAround(r[0], r[1], at, 1 / 1.2);
    assert.ok(isDrawable(r[0], r[1], LEAST_X), `at ${at}: ${r}`);
    const out = zoomRangeAround(r[0], r[1], at, 1.2);
    assert.ok(out[1] - out[0] > r[1] - r[0]);
  }
});
