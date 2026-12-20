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

test("the name clears the next line, wraps and viewport edges before using the margin", () => {
  const bounds = { top: 0, bottom: 60, left: 10, right: 300 };
  const top = { top: 0, bottom: 16, left: 10, right: 155 };
  const row = { ...top, top: 20, bottom: 36, right: 200 };
  const next = { ...top, top: 40, bottom: 56, right: 235 };
  const place = namePosition([top, row, next], bounds, 95, 38, 45, 17);
  assert.ok(place && place.left >= next.right && place.left + 45 <= bounds.right);
  assert.equal(
    namePosition(
      [top, row, next].map((r) => ({ ...r, right: 296 })),
      bounds,
      95,
      38,
      45,
      17,
    ),
    null,
  );
});
