import assert from "node:assert/strict";
import { test } from "node:test";
import { advance, namePosition, still } from "../src/people/textPointerModel.ts";

const start = still({ x: 0, y: 30, pos: 0 }, 0);
const goal = { x: 120, y: 30, pos: 12 };

test("the pointer covers the same distance at different frame rates, with a 50 ms time constant", () => {
  const direct = advance(start, goal, 50);
  const sparse = [7, 23, 40, 50].reduce((state, time) => advance(state, goal, time), start);
  assert.ok(Math.abs(direct.x - 120 * (1 - 1 / Math.E)) < 1e-8);
  assert.ok(Math.abs(direct.x - sparse.x) < 1e-8);
  assert.equal(direct.length, 30);
  const slow = advance(direct, goal, 150);
  assert.ok(slow.length > 0 && slow.length < 10);
  assert.deepEqual(advance(slow, goal, 500), still(goal, 500));
  const reverse = advance(direct, start, 55);
  assert.ok(reverse.length < 0 && -reverse.length <= direct.x - reverse.x);
});

test("jumps switch rows while invisible and never draw a trail between them", () => {
  for (const jump of [
    { ...goal, y: 54 },
    { ...goal, x: 400 },
  ]) {
    const leaving = advance(start, jump, 35);
    assert.equal(leaving.opacity, 0.5);
    assert.equal(leaving.x, start.x);
    assert.equal(leaving.y, start.y);
    const latest = { ...jump, x: jump.x + 5 };
    const arrival = advance(leaving, latest, 70);
    assert.equal(arrival.opacity, 0);
    assert.equal(arrival.x, latest.x);
    assert.equal(arrival.y, latest.y);
    assert.equal(arrival.length, 0);
    assert.deepEqual(advance(arrival, latest, 160), still(latest, 160));
  }
});

test("names attach below their dots and flip at the edges without moving to a margin", () => {
  const bounds = { top: 0, bottom: 90, left: 0, right: 320 };
  const dot = { left: 100, right: 106, top: 50, bottom: 56 };
  const first = namePosition(dot, 34, 13, bounds, [dot]);
  assert.deepEqual(first, { left: 105, top: 57, right: 139, bottom: 70 });
  const next = namePosition(dot, 34, 13, bounds, [dot, first]);
  assert.equal(next.top, first.top);
  assert.ok(next.right < first.left && next.right >= dot.left);
  const corner = { ...dot, left: 314, right: 320, top: 84, bottom: 90 };
  const flipped = namePosition(corner, 34, 13, bounds, [corner]);
  assert.equal(flipped.bottom, 83);
  assert.ok(flipped.right <= bounds.right && flipped.right >= corner.left);
});

test("exhausted sides never detach or suppress a name", () => {
  const bounds = { top: 0, bottom: 90, left: 0, right: 320 };
  const dot = { left: 100, right: 106, top: 50, bottom: 56 };
  assert.deepEqual(namePosition(dot, 34, 13, bounds, [bounds]), namePosition(dot, 34, 13, bounds, []));
});
