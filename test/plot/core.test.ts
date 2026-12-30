// The plots' shared core (src/plot/core/): the keys every plot reads the same, and linked x.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isDrawable, LEAST_X } from "../../src/scope/interact.ts";
import { drawXCursors, zoomRangeAround } from "../../src/plot/core/interact.ts";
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
  const text = { isContentEditable: true, closest: () => null } as unknown as EventTarget;
  assert.equal(plotKey({ key: "c", target: text }), null, "and one typed in an editor's text the text's");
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

test("a cursor's letter is in the middle of its flag, however the plot left the canvas's text", () => {
  const drawn: unknown[] = [];
  const nothing = () => {};
  const ctx = {
    textAlign: "right",
    textBaseline: "middle",
    ...{ save: nothing, restore: nothing, beginPath: nothing, moveTo: nothing, lineTo: nothing, stroke: nothing },
    ...{ setLineDash: nothing, fillRect: nothing },
    fillText(text: string, x: number, y: number) {
      drawn.push([text, this.textAlign, this.textBaseline, x, y]);
    },
  };
  const u = { bbox: { left: 0, top: 10, width: 300, height: 100 }, valToPos: (v: number) => v };
  drawXCursors(ctx as never, u as never, [100, 200], { labels: ["A", "B"], ink: "#000", screenBg: "#fff" });
  assert.deepEqual(drawn, [
    ["A", "center", "alphabetic", 100, 20],
    ["B", "center", "alphabetic", 200, 20],
  ]);
});
