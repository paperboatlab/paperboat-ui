import assert from "node:assert/strict";
import { test } from "node:test";
import { tickets } from "../src/hooks/useTickets.ts";

test("only the last ticket taken still is the last", () => {
  const take = tickets();
  const first = take();
  assert.ok(first());
  const second = take();
  assert.deepEqual([first(), second()], [false, true]);
  take();
  assert.deepEqual([first(), second()], [false, false]);
});

test("each source counts its own", () => {
  const a = tickets()();
  tickets()();
  assert.ok(a());
});
