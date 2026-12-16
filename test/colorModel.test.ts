// The colour wheel's pure half (src/controls/colorModel.ts): codes read as #rrggbb, a colour goes to hue, strength and
// brightness and back with no change, a press on the wheel gives a hue and a strength that put the handle back where it
// was pressed, and the arrow keys' steps. (The part in a browser is colorWheelBrowser.test.ts.)
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  colorTone,
  couldBeColor,
  handleAt,
  hexOf,
  hsvOf,
  nudge,
  parseColor,
  wheelAt,
} from "../src/controls/colorModel.ts";
import { hexOfComputed } from "../src/controls/colorOf.ts";

test("a code reads as #rrggbb in lower case: with or without the #, in any case, with spaces round it", () => {
  assert.equal(parseColor("#d92d20"), "#d92d20");
  assert.equal(parseColor("D92D20"), "#d92d20");
  assert.equal(parseColor("  #D92d20\n"), "#d92d20", "a pasted code often has spaces");
  assert.equal(parseColor("#000000"), "#000000");
  for (const bad of ["", "#", "banana", "#d92d2", "#d92d200", "#12345g", "rgb(1,2,3)", "#d92d20ff", "d92d 20"])
    assert.equal(parseColor(bad), null, JSON.stringify(bad));
});

test("three digits are a code only when asked: typed, they are the start of six", () => {
  assert.equal(parseColor("#d92"), null);
  assert.equal(parseColor("#d92", true), "#dd9922");
  assert.equal(parseColor("FFF", true), "#ffffff");
  assert.equal(parseColor("#d9", true), null);
  assert.equal(parseColor("#d92d", true), null);
});

test("what could still become a code is not yet wrong; what no more typing can mend is", () => {
  for (const ok of ["", "#", "#d", "#d92d", "d92d20", " #D92D20 "]) assert.equal(couldBeColor(ok), true, ok);
  for (const no of ["banana", "#d92d2x", "#d92d200", "d92d200", "red", "#d 92"])
    assert.equal(couldBeColor(no), false, no);
});

test("hue, strength and brightness: the primaries and the greys", () => {
  assert.deepEqual(hsvOf("#ff0000"), { h: 0, s: 1, v: 1 });
  assert.deepEqual(hsvOf("#00ff00"), { h: 120, s: 1, v: 1 });
  assert.deepEqual(hsvOf("#0000ff"), { h: 240, s: 1, v: 1 });
  assert.deepEqual(hsvOf("#ffffff"), { h: 0, s: 0, v: 1 });
  assert.deepEqual(hsvOf("#000000"), { h: 0, s: 0, v: 0 });
  assert.equal(hexOf({ h: 0, s: 0, v: 0.5 }), "#808080");
  assert.equal(hexOf({ h: 60, s: 1, v: 1 }), "#ffff00");
  assert.equal(hexOf({ h: 359.5, s: 1, v: 1 }), "#ff0002");
  assert.equal(hexOf({ h: 360, s: 1, v: 1 }), "#ff0000", "a full turn is the start");
});

test("every colour goes to hue, strength and brightness and back to the same #rrggbb", () => {
  // all 16.7 million is a few seconds; a stride through them that touches every channel value keeps the test quick
  let n = 0;
  for (let r = 0; r < 256; r += 3)
    for (let g = 0; g < 256; g += 5)
      for (let b = 0; b < 256; b += 7) {
        const hex = `#${[r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
        assert.equal(hexOf(hsvOf(hex)), hex);
        n++;
      }
  assert.ok(n > 40_000);
  for (let i = 0; i < 256; i++) {
    const g = `#${i.toString(16).padStart(2, "0").repeat(3)}`;
    assert.equal(hexOf(hsvOf(g)), g, "the greys");
  }
});

test("a press gives the hue as the angle from the top and the strength as the distance from the middle", () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is ${b}`);
  near(wheelAt(0, 1, 77).h, 0);
  near(wheelAt(1, 0, 77).h, 90);
  near(wheelAt(0, -1, 77).h, 180);
  near(wheelAt(-1, 0, 77).h, 270);
  near(wheelAt(Math.sin(Math.PI / 3) * 0.5, Math.cos(Math.PI / 3) * 0.5, 0).h, 60);
  near(wheelAt(0.3, 0.4, 0).s, 0.5);
  assert.equal(wheelAt(3, 4, 0).s, 1, "past the edge is the edge");
  assert.deepEqual(wheelAt(0.02, -0.02, 200), { h: 200, s: 0 }, "the middle is no hue: the one it had stays");
  assert.equal(wheelAt(-0, -1, 0).h, 180, "straight down, from the left or the right");
});

test("the handle goes back where the press was: hue and strength to a place and a place to hue and strength", () => {
  for (const [h, s] of [
    [0, 1],
    [45, 0.5],
    [200, 0.75],
    [359, 0.2],
  ]) {
    const at = handleAt(h, s);
    const p = wheelAt((at.left - 50) / 50, -(at.top - 50) / 50, 0);
    assert.ok(Math.abs(p.h - h) < 1e-9 && Math.abs(p.s - s) < 1e-9, `${h}, ${s}`);
  }
  assert.deepEqual(handleAt(0, 1), { left: 50, top: 0 }, "full red is at the top");
  assert.deepEqual(handleAt(90, 0), { left: 50, top: 50 }, "no strength is the middle");
  // from a colour to its handle and back: the wheel shows the colour that was pressed
  const c = hexOf({ h: 130, s: 0.62, v: 0.8 });
  const { h, s } = hsvOf(c);
  const at = handleAt(h, s);
  assert.ok(Math.abs(at.left - handleAt(130, 0.62).left) < 0.5 && Math.abs(at.top - handleAt(130, 0.62).top) < 0.5);
});

test("the arrow keys: left and right turn the hue, up and down set the strength, Shift takes five steps", () => {
  const c = { h: 10, s: 0.5, v: 0.8 };
  assert.deepEqual(nudge(c, "ArrowRight"), { h: 14, s: 0.5, v: 0.8 });
  assert.deepEqual(nudge(c, "ArrowLeft"), { h: 6, s: 0.5, v: 0.8 });
  assert.equal(nudge(c, "ArrowLeft", true)?.h, 350, "Shift turns past the top");
  assert.equal(nudge({ ...c, h: 358 }, "ArrowRight")?.h, 2);
  assert.ok(Math.abs((nudge(c, "ArrowUp")?.s ?? 0) - 0.54) < 1e-9);
  assert.ok(Math.abs((nudge(c, "ArrowDown", true)?.s ?? 0) - 0.3) < 1e-9);
  assert.equal(nudge({ ...c, s: 0.99 }, "ArrowUp")?.s, 1, "strength stops at the edge");
  assert.equal(nudge({ ...c, s: 0.01 }, "ArrowDown")?.s, 0, "and at the middle");
  assert.equal(nudge(c, "a"), null);
  assert.equal(nudge(c, "Tab"), null);
});

test("a pale colour, a dark one and the rest", () => {
  assert.equal(colorTone("#ffffff"), "light");
  assert.equal(colorTone("#f2f2ee"), "light");
  assert.equal(colorTone("#0d0d0d"), "dark");
  assert.equal(colorTone("#000000"), "dark");
  for (const mid of ["#d92d20", "#05a5b3", "#b08e05", "#675492", "#808080"]) assert.equal(colorTone(mid), "mid", mid);
});

test("a computed colour as #rrggbb, whether the browser says rgb(), rgba() or color(srgb …)", () => {
  assert.equal(hexOfComputed("rgb(217, 45, 32)"), "#d92d20");
  assert.equal(hexOfComputed("rgba(13, 13, 13, 1)"), "#0d0d0d");
  assert.equal(hexOfComputed("color(srgb 0.85 0.176 0.125)"), "#d92d20");
  assert.equal(hexOfComputed("transparent"), null);
});
