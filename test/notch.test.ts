// The notch (paperboat-ui#119): where it sits in a bay, the outline that joins the frame, and its idle timer.
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { NOTCH_SIZE, notchGeometry, notchPath, notchTimer } from "../src/notch.ts";

test("at rest a 132×28 stadium in the middle; open as wide as 560 allows, centred", () => {
  const g = notchGeometry(1076, 830);
  assert.deepEqual(g.rest, { x: 472, w: 132, h: 28, r: 14 });
  assert.deepEqual(g.open, { x: 258, w: 560, h: 40, r: 20 });
  assert.deepEqual(g.tall, { x: 472, w: 132, h: 40, r: 20 });  // the step: rises first, then widens
  assert.equal(g.height, 42);  // the open rise, the bay's border, and the px the fill closes in
  assert.deepEqual(g.yields, []);
});

test("in a narrow bay it keeps clear of the sides, past its fillets", () => {
  const g = notchGeometry(400, 300);
  const f = NOTCH_SIZE.fillet, side = 1 + 12 + f;
  assert.equal(g.open.x, side);
  assert.equal(g.open.w, 400 - 2 * side);
});

test("it never covers what it avoids: the canvas tools push it right, a yielding minimap steps aside", () => {
  // Simplicial at 960 px: the bay 596×530; the canvas tools and the minimap 12 px over the Flow panel's foot (the gutter 14 over the bay's)
  const tools = { x: 27, y: 479, w: 110, h: 24 }, minimap = { x: 408, y: 403, w: 160, h: 100, yieldTo: true };
  const g = notchGeometry(596, 530, [tools, minimap]);
  assert.ok(g.open.x - NOTCH_SIZE.fillet >= tools.x + tools.w + 6, "clear of the tools");
  assert.ok(g.rest.x >= tools.x + tools.w, "the rest shape too");
  assert.deepEqual(g.yields, [1]);
  // at 1440 px the minimap is out of the way: nothing yields
  assert.deepEqual(notchGeometry(1076, 830, [{ ...tools }, { x: 888, y: 703, w: 160, h: 100, yieldTo: true }]).yields, []);
  // something outside the notch's band (high in the bay) doesn't count
  assert.deepEqual(notchGeometry(1076, 830, [{ x: 300, y: 10, w: 400, h: 50 }]).open.w, 560);
  // one on the right that may not yield narrows it from the right
  const right = notchGeometry(1076, 830, [{ x: 700, y: 790, w: 300, h: 30 }]);
  assert.ok(right.open.x + right.open.w + NOTCH_SIZE.fillet <= 700 - 6);
});

test("the top edge counts what reaches into the band from the top", () => {
  const g = notchGeometry(1076, 830, [{ x: 20, y: 0, w: 300, h: 30 }], NOTCH_SIZE, "top");
  assert.ok(g.open.x >= 320);
  assert.equal(notchGeometry(1076, 830, [{ x: 20, y: 0, w: 300, h: 30 }]).open.x, 258);  // at the bottom it doesn't
});

test("the outline leaves the bay's edge in fillets and is the same commands at every size (so CSS can morph it)", () => {
  const g = notchGeometry(1076, 830);
  const rest = notchPath(g.height, g.rest, 8, false), open = notchPath(g.height, g.open, 8, false);
  const cmds = (d: string) => d.replace(/[-\d.]+/g, "").replace(/\s+/g, " ");
  assert.equal(cmds(rest), cmds(open));
  assert.match(rest, /^M 464 41\.5 A 8 8 0 0 0 472 33\.5 /);  // from the border's middle line, a fillet up
  assert.match(rest, / 612 41\.5$/);  // and back down to it past the right side
  const fill = notchPath(g.height, g.rest, 8, true);
  assert.match(fill, /L 612 43 L 464 43 Z$/, "the fill closes under the bay's border, hiding it");
  assert.match(rest, / L 472 27 A 14 14 0 0 1 486 13 /, "the top 28 px over the bay's inner edge, round");
});

test("it closes once idle, and waits again while busy", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let closed = 0, busy = false;
    const t = notchTimer(2500, () => closed++, () => busy);
    t.arm();
    mock.timers.tick(2400);
    t.arm();  // the pointer came back and left again: the wait starts over
    mock.timers.tick(2400);
    assert.equal(closed, 0);
    busy = true;  // a menu in it is open
    mock.timers.tick(200);
    assert.equal(closed, 0);
    busy = false;
    mock.timers.tick(2500);
    assert.equal(closed, 1);
    t.arm();
    t.cancel();
    mock.timers.tick(5000);
    assert.equal(closed, 1);
  } finally {
    mock.timers.reset();
  }
});
