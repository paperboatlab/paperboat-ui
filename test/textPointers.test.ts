import assert from "node:assert/strict";
import { test } from "node:test";
import { advance, namePosition, nameSlots, still } from "../src/people/textPointerModel.ts";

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

test("the name tracks the moving dot through a nearby gap, clear of both rows at every scale", () => {
  for (const scale of [0.8, 1, 1.25, 2]) {
    const bounds = { top: 0, bottom: 90 * scale, left: 0, right: 320 * scale };
    const rows = [
      { ...bounds, bottom: 35 * scale },
      { ...bounds, top: 49.5 * scale, bottom: 66 * scale },
      { ...bounds, top: 70 * scale },
    ];
    const width = 34 * scale,
      height = 13 * scale,
      y = 68 * scale;
    const slots = nameSlots(rows, bounds, y, width, height, scale);
    for (const x of [20, 85, 110, 200, 290]) {
      const place = namePosition(slots, x * scale, y, width, height, scale);
      assert.ok(place);
      assert.ok(place.top > rows[0].bottom && place.top + height < rows[1].top);
      assert.ok(Math.abs(place.left + width / 2 - x * scale) < 0.01);
    }
  }
});

test("consider mixed-size runs on either side, and never return an occupied fallback", () => {
  const bounds = { top: 0, bottom: 90, left: 0, right: 300 };
  const rows = [
    { ...bounds, right: 100 },
    { ...bounds, left: 148, right: 220, bottom: 75 },
    { ...bounds, left: 265 },
  ];
  const slots = nameSlots(rows, bounds, 45, 34, 13, 1);
  const a = namePosition(slots, 160, 45, 34, 13, 1);
  const b = namePosition(slots, 210, 45, 34, 13, 1);
  assert.ok(a && a.left > 100 && a.left + 34 < 148);
  assert.ok(b && b.left > 220 && b.left + 34 < 265);
  assert.deepEqual(nameSlots([bounds], bounds, 45, 34, 13, 1), []);
  assert.equal(namePosition([], 160, 45, 34, 13, 1), undefined);
});
