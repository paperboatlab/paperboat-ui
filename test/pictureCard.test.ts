import assert from "node:assert/strict";
import { test } from "node:test";
import { pressOf } from "../src/controls/itemListModel.ts";
import { pickCard } from "../src/controls/pictureCardModel.ts";

// PictureCard's rules: which cards a press picks, one group at a time, and what Ctrl, ⌘ and Shift ask for.

const drive = ["d4", "d3", "d2", "d1"]; // as shown, the newest first
const rig = ["r2", "r1"];

test("a plain press picks one card alone, and puts away the only one picked", () => {
  assert.deepEqual(pickCard({ group: drive, picked: [], anchor: undefined, id: "d3", how: "one" }).picked, ["d3"]);
  assert.deepEqual(pickCard({ group: drive, picked: ["d3"], anchor: "d3", id: "d3", how: "one" }).picked, []);
  // one of several: it alone stays
  assert.deepEqual(pickCard({ group: drive, picked: ["d3", "d1"], anchor: "d1", id: "d3", how: "one" }).picked, ["d3"]);
});

test("Ctrl or the tick adds and takes away one card, in the group's order", () => {
  const two = pickCard({ group: drive, picked: ["d1"], anchor: "d1", id: "d3", how: "toggle" });
  assert.deepEqual(two, { picked: ["d3", "d1"], anchor: "d3" });
  assert.deepEqual(pickCard({ group: drive, picked: two.picked, anchor: "d3", id: "d1", how: "toggle" }).picked, [
    "d3",
  ]);
  assert.deepEqual(pickCard({ group: drive, picked: ["d3"], anchor: "d3", id: "d3", how: "toggle" }).picked, []);
});

test("Shift takes the run from the last press; with Ctrl it adds the run", () => {
  assert.deepEqual(pickCard({ group: drive, picked: ["d4"], anchor: "d4", id: "d2", how: "range" }), {
    picked: ["d4", "d3", "d2"],
    anchor: "d4",
  });
  assert.deepEqual(pickCard({ group: drive, picked: ["d4", "d2"], anchor: "d2", id: "d1", how: "add" }).picked, [
    "d4",
    "d2",
    "d1",
  ]);
  // nothing to run from, or it is gone: the card alone
  assert.deepEqual(pickCard({ group: drive, picked: [], anchor: undefined, id: "d2", how: "range" }).picked, ["d2"]);
  assert.deepEqual(pickCard({ group: drive, picked: ["d4"], anchor: "d9", id: "d2", how: "range" }).picked, ["d2"]);
});

test("cards of two groups are never picked together", () => {
  for (const how of ["one", "toggle", "range", "add"] as const)
    assert.deepEqual(pickCard({ group: rig, picked: ["d3", "d1"], anchor: "d3", id: "r2", how }).picked, ["r2"], how);
});

test("what a click asks for", () => {
  const e = { shiftKey: false, ctrlKey: false, metaKey: false };
  assert.equal(pressOf(e), "one");
  assert.equal(pressOf({ ...e, ctrlKey: true }), "toggle");
  assert.equal(pressOf({ ...e, metaKey: true }), "toggle");
  assert.equal(pressOf({ ...e, shiftKey: true }), "range");
  assert.equal(pressOf({ ...e, shiftKey: true, ctrlKey: true }), "add");
});
