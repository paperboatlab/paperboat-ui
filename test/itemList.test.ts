import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dragShifts,
  dropAt,
  firstLetters,
  itemIds,
  moveItems,
  moves,
  pressItem,
  shownItems,
  stepTo,
  type ItemNode,
} from "../src/controls/itemListModel.ts";

const tree: ItemNode[] = [{ id: "a" }, { id: "run", items: [{ id: "s1" }, { id: "s2" }] }, { id: "b" }];

test("the rows shown: folded items only while their heading is open, each with its level, place and heading", () => {
  assert.deepEqual(
    shownItems(tree, () => false).map((r) => r.item.id),
    ["a", "run", "b"],
  );
  assert.deepEqual(
    shownItems(tree, () => true).map((r) => [r.item.id, r.level, r.parent, r.at, r.of, r.top]),
    [
      ["a", 1, undefined, 1, 3, 0],
      ["run", 1, undefined, 2, 3, 1],
      ["s1", 2, "run", 1, 2, 1],
      ["s2", 2, "run", 2, 2, 1],
      ["b", 1, undefined, 3, 3, 2],
    ],
  );
  assert.deepEqual(itemIds(tree), ["a", "s1", "s2", "b"], "a heading isn't chosen; its items are, shown or not");
});

test("a press chooses one, Ctrl adds or takes away, Shift takes the run from the last plain press", () => {
  const all = ["a", "b", "c", "d"];
  const press = (
    chosen: string[],
    anchor: string | undefined,
    id: string,
    how: Parameters<typeof pressItem>[0]["how"],
  ) => pressItem({ shown: all, all, chosen, anchor, id, how });
  assert.deepEqual(press(["a", "b"], "a", "c", "one"), { chosen: ["c"], anchor: "c" });
  assert.deepEqual(press(["c"], "c", "a", "toggle"), { chosen: ["a", "c"], anchor: "a" }, "in the list's order");
  assert.deepEqual(press(["a", "c"], "a", "a", "toggle"), { chosen: ["c"], anchor: "a" });
  assert.deepEqual(press(["b"], "b", "d", "range"), { chosen: ["b", "c", "d"], anchor: "b" });
  assert.deepEqual(press(["b", "c", "d"], "b", "a", "range"), { chosen: ["a", "b"], anchor: "b" }, "from the anchor");
  assert.deepEqual(press(["a"], "c", "d", "add"), { chosen: ["a", "c", "d"], anchor: "c" });
  assert.deepEqual(press([], undefined, "c", "range"), { chosen: ["c"], anchor: "c" }, "no anchor yet");
  // a chosen item folded away stays chosen when another is added
  assert.deepEqual(pressItem({ shown: ["a"], all, chosen: ["c"], anchor: "a", id: "a", how: "toggle" }).chosen, [
    "a",
    "c",
  ]);
});

test("one at most: a press chooses it, Ctrl on the chosen one lets it go", () => {
  const one = (chosen: string[], id: string, how: "one" | "range" | "toggle") =>
    pressItem({ shown: ["a", "b"], all: ["a", "b"], chosen, anchor: "a", id, how, single: true }).chosen;
  assert.deepEqual(one(["a"], "b", "range"), ["b"]);
  assert.deepEqual(one(["a"], "b", "toggle"), ["b"]);
  assert.deepEqual(one(["b"], "b", "toggle"), []);
});

test("moved items go together, in their order, before the one at `to`", () => {
  const list = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
  const at = (ids: string[], to: number) => moveItems(list, ids, to).map((x) => x.id);
  assert.deepEqual(at(["b"], 4), ["a", "c", "d", "b", "e"]);
  assert.deepEqual(at(["d"], 0), ["d", "a", "b", "c", "e"]);
  assert.deepEqual(at(["a", "c"], 5), ["b", "d", "e", "a", "c"]);
  assert.deepEqual(at(["e", "b"], 3), ["a", "c", "b", "e", "d"], "their order in the list, not in `ids`");
  const order = list.map((x) => x.id);
  assert.equal(moves(order, ["b"], 1), false, "before itself");
  assert.equal(moves(order, ["b"], 2), false, "before the one after it");
  assert.equal(moves(order, ["b"], 3), true);
  assert.equal(moves(order, ["a", "c"], 1), true, "gathering two apart changes the order");
});

test("Alt ↑ ↓ steps past the first or the last of what moves", () => {
  const order = ["a", "b", "c", "d"];
  const step = (ids: string[], dir: -1 | 1) => moveItems(order, ids, stepTo(order, ids, dir), (x) => x);
  assert.deepEqual(step(["b"], -1), ["b", "a", "c", "d"]);
  assert.deepEqual(step(["b"], 1), ["a", "c", "b", "d"]);
  assert.deepEqual(step(["b", "c"], 1), ["a", "d", "b", "c"]);
  assert.deepEqual(step(["a"], -1), order, "at the top already");
  assert.deepEqual(step(["d"], 1), order, "at the bottom already");
});

// rows of different heights with a 2 px gap: 40, 100, 40, 40
const blocks = [
  { top: 0, height: 40 },
  { top: 42, height: 100 },
  { top: 144, height: 40 },
  { top: 186, height: 40 },
];

test("a drag drops where the pointer is, by the rows' middles; over the row it took, nowhere", () => {
  assert.equal(dropAt(blocks, 0, 20), null, "where it began");
  assert.equal(dropAt(blocks, 0, 39), null);
  assert.equal(dropAt(blocks, 0, 80), 1, "short of the tall row's middle: still before it");
  assert.equal(dropAt(blocks, 0, 100), 2);
  assert.equal(dropAt(blocks, 0, 500), 4);
  assert.equal(dropAt(blocks, 2, -10), 0);
});

test("rows of different heights move aside by the dragged ones' height, and the dragged stay inside the list", () => {
  // the tall one dragged to the end: the two after it move up by its height and the gap
  assert.deepEqual(dragShifts(blocks, [1], 1, 4, 90, 2), [0, 90 - 6, -102, -102]);
  // the last one to the top: the others move down by its height
  assert.deepEqual(dragShifts(blocks, [3], 3, 0, -500, 2), [42, 42, 42, -186]);
  // two apart, gathered under the pointer
  assert.deepEqual(dragShifts(blocks, [0, 2], 2, 4, 30, 2), [132, -42, 30, -84]);
  assert.deepEqual(dragShifts(blocks, [1], 1, null, 5, 2), [0, 5, 0, 0], "over its own place: the others stay");
});

test("a text's picture is its first two letters, an emoji one of them", () => {
  assert.equal(firstLetters("  Low pass "), "Lo");
  assert.equal(firstLetters("👩‍🚀 astronaut"), "👩‍🚀 ");
  assert.equal(firstLetters("é"), "é");
  assert.equal(firstLetters(""), "");
});
