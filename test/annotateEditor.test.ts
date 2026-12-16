// The annotate editor's pure half (src/annotate/editor.ts), as Shots' editor did it: the strip and its keys, the part
// under the pointer, the next number and letter, Ctrl Z, the list's order and Retake's ways on for a mark whose part is
// gone. Placing, moving and resizing a mark are in freehand.test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SceneMark as Mark, Suggestion } from "../src/annotate/index.ts";
import {
  commit,
  history,
  keepWhereItWas,
  lastOf,
  markWhere,
  nextLabel,
  orderWith,
  partAt,
  putOnPart,
  TOOLS,
  toolForKey,
  undo,
  waitingWhy,
} from "../src/annotate/editor.ts";

const parts: Suggestion[] = [
  { anchor: { label: "Files" }, rect: [0, 56, 250, 830], tag: "section" },
  { anchor: { help: "run-cell" }, rect: [600, 70, 90, 24], tag: "button" },
  { anchor: { text: "main.jl", in: { label: "Files" } }, rect: [10, 120, 200, 24], tag: "button" },
];

test("the tool strip: Shots' tools and keys, in order", () => {
  assert.deepEqual(
    TOOLS.map((t) => `${t.label} ${t.key}`),
    ["Select V", "Focus F", "Number N", "Letter L", "Arrow A", "Box B", "Text T", "Redact R", "Crop C", "Pen P"],
  );
  assert.equal(toolForKey("n"), "number");
  assert.equal(toolForKey("z"), undefined);
});

test("the part under the pointer is the smallest one there", () => {
  assert.deepEqual(partAt(parts, [20, 130])?.anchor, { text: "main.jl", in: { label: "Files" } });
  assert.deepEqual(partAt(parts, [20, 500])?.anchor, { label: "Files" });
  assert.equal(partAt(parts, [1000, 800]), null);
});

test("the next number is one more than the highest, the next letter the first not taken", () => {
  const marks: Mark[] = [
    { kind: "number", n: 1, at: [1, 1] },
    { kind: "number", n: 4, at: [2, 2] },
    { kind: "letter", n: "A", at: [3, 3] },
    { kind: "letter", n: "C", at: [4, 4] },
  ];
  assert.equal(nextLabel(marks, "number"), 5);
  assert.equal(nextLabel(marks, "letter"), "B");
  assert.equal(nextLabel([], "number"), 1);
});

test("undo goes back one change at a time", () => {
  let h = history<Mark[]>([]);
  h = commit(h, [{ kind: "number", n: 1, at: [1, 1] }]);
  h = commit(h, [...h.now, { kind: "box", rect: [0, 0, 5, 5] }]);
  assert.equal(h.now.length, 2);
  h = undo(h);
  assert.equal(h.now.length, 1);
  h = undo(undo(h));
  assert.deepEqual(h.now, []);
});

test("a mark whose part is gone: kept where it was, or put on another part", () => {
  const m: Mark = { kind: "number", n: 1, on: { label: "Files" }, place: "top-right", legend: "Open the script." };
  assert.deepEqual(keepWhereItWas(m, { kind: "number", n: "1", at: [250, 56] }), {
    kind: "number",
    n: 1,
    legend: "Open the script.",
    at: [250, 56],
  });
  const box: Mark = { kind: "box", on: { label: "Files" } };
  assert.deepEqual(putOnPart(box, parts[1]), { kind: "box", on: { help: "run-cell" } });
  assert.deepEqual(putOnPart({ kind: "focus", regions: [[1, 2, 3, 4]] }, parts[1]), {
    kind: "focus",
    on: [{ help: "run-cell" }],
  });
  assert.deepEqual(keepWhereItWas(box, { kind: "box", rect: [0, 56, 250, 830] }), {
    kind: "box",
    rect: [0, 56, 250, 830],
  });
  assert.equal(markWhere(m), 'label "Files"');
  assert.equal(markWhere({ kind: "box", rect: [1, 2, 3, 4] }), "area 1, 2, 3, 4");
  assert.equal(
    waitingWhy([{ text: "main.jl", in: { label: "Files" } }]),
    'Its part is gone: text "main.jl" in label "Files" is not in the window now.',
  );
});

test("another order: the chosen marks go together, in the order they had, before the one named", () => {
  assert.deepEqual(orderWith(4, [0], 3), [1, 2, 0, 3]);
  assert.deepEqual(orderWith(4, [3, 1], 0), [1, 3, 0, 2]);
  assert.deepEqual(orderWith(4, [0, 2], 4), [1, 3, 0, 2]);
  assert.deepEqual(orderWith(3, [1], 1), [0, 1, 2], "dropped where it was");
});

test("where a waiting mark was stays with the mark when others are deleted or put in another order", () => {
  const then: Mark[] = [
    { kind: "number", n: 1, on: { label: "Files" } },
    { kind: "number", n: 2, on: { label: "Plots" }, place: "right" },
    { kind: "box", on: { label: "Run" } },
  ];
  const drawn = [undefined, { kind: "number" as const, n: "2", at: [5, 6] as [number, number] }, undefined];
  assert.deepEqual(lastOf([then[1], then[0]], then, drawn), [drawn[1], undefined]);
  const worded = { ...then[1], legend: "Read the plot" };
  assert.deepEqual(lastOf([worded], then, drawn), [drawn[1]], "a legend typed since is no other place");
});
