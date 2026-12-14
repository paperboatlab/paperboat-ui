// The Board's cards come and go (julix#224 stage 1): a card removed leaves the layout without its place, and Undo
// (the card back with the layout from before) puts everything where it was; a card dropped on a cell takes it and what
// it lands on makes way; a drop's cell stays inside the columns; the automatic order with no Flow to sort by.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  arrange,
  autoOrder,
  type BoardCard,
  type BoardLayout,
  cellsOf,
  dropCell,
  layoutOf,
  moveInstrument,
  placeCard,
  withoutCard,
} from "../src/board/layout.ts";

const where = (cards: Record<string, BoardCard>, layout: BoardLayout | undefined, columns = 6) =>
  Object.fromEntries(arrange(cards, layout, columns).instruments.map((p) => [p.block, [p.col, p.row, p.w, p.h]]));

test("the automatic order with no Flow: by order, then as the cards are listed", () => {
  assert.deepEqual(autoOrder({ c: {}, a: {}, b: { order: 0 } }), ["b", "c", "a"]);
});

test("a removed card: the layout loses its place; Undo with the layout from before puts every card back", () => {
  const cards: Record<string, BoardCard> = { a: {}, b: { size: "large" }, c: {}, d: { size: "compact" } };
  const before = moveInstrument(arrange(cards, undefined, 6), "c", 4, 2);
  const placed = where(cards, before);
  const after = withoutCard(before, "b");
  assert.equal(
    after?.instruments?.some((i) => i.block === "b"),
    false,
  );
  const { b: _gone, ...rest } = cards;
  // the rest close up: the automatic ones fill the room; c keeps its place
  const closed = where(rest, after);
  assert.deepEqual(closed.c, placed.c);
  assert.equal(closed.b, undefined);
  // Undo: the card back, the layout from before
  assert.deepEqual(where(cards, before), placed);
  // a layout that never held it is the same layout, and none stays none
  assert.equal(withoutCard(before, "zz"), before);
  assert.equal(withoutCard(undefined, "a"), undefined);
});

test("a card dropped on a cell takes it, and what it lands on makes way", () => {
  const cards: Record<string, BoardCard> = { a: {}, b: {}, theta: { size: "compact" } };
  const auto = where({ a: {}, b: {} }, undefined);
  assert.deepEqual(auto, { a: [0, 0, 2, 1], b: [2, 0, 2, 1] });
  const next = placeCard(undefined, "theta", { col: 2, row: 0 });
  assert.deepEqual(next.instruments?.[0], { block: "theta", at: [2, 0] });
  const now = where(cards, next);
  assert.deepEqual(now.theta, [2, 0, 1, 1]);
  // b, in the automatic order, takes the first spot left
  assert.deepEqual(now.b, [3, 0, 2, 1]);
  // dropped again elsewhere: it moves, listed once
  const again = placeCard(next, "theta", { col: 0, row: 1 }, "", "large");
  assert.deepEqual(
    again.instruments?.filter((i) => i.block === "theta"),
    [{ block: "theta", size: "large", at: [0, 1] }],
  );
  // on a tabbed layout, the open tab
  const tabbed = placeCard({ tabs: ["Main", "Runs"], instruments: [] }, "theta", { col: 1, row: 1 }, "Runs");
  assert.equal(tabbed.instruments?.[0].tab, "Runs");
  assert.deepEqual(
    arrange(cards, tabbed, 6).instruments.find((p) => p.block === "theta"),
    { block: "theta", size: "compact", col: 1, row: 1, w: 1, h: 1, tab: "Runs" },
  );
});

test("a drop's cell: its top-left under the pointer, kept inside the columns", () => {
  assert.deepEqual(dropCell({ col: 5, row: 2 }, 2, 6), { col: 4, row: 2 });
  assert.deepEqual(dropCell({ col: -1, row: -3 }, 1, 6), { col: 0, row: 0 });
  assert.deepEqual(dropCell({ col: 3, row: 0 }, 9, 6), { col: 0, row: 0 });
  assert.deepEqual(cellsOf("xlarge"), [3, 3]);
  assert.deepEqual(cellsOf([4, 2]), [4, 2]);
});

test("layoutOf records a drop exactly: arranged again, nothing moves", () => {
  const cards: Record<string, BoardCard> = { a: {}, b: { size: "large" }, c: {} };
  const dropped = placeCard(layoutOf(arrange(cards, undefined, 6)), "c", { col: 0, row: 0 });
  const once = where(cards, dropped);
  assert.deepEqual(where(cards, layoutOf(arrange(cards, dropped, 6))), once);
});
