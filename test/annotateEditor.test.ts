// The annotate editor's pure half (src/annotate/editor.ts), as Shots' editor did it: a click on a part anchors the
// mark there (a number on the nearest corner), a drag or a click on nothing marks pixels, focus gathers parts, an
// arrow takes two clicks, Ctrl Z undoes, and Retake's ways on for a mark whose part is gone.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { SceneMark as Mark, Suggestion } from "../src/annotate/index.ts";
import {
  commit,
  history,
  keepWhereItWas,
  lastOf,
  markWhere,
  nearestPlace,
  nextLabel,
  orderWith,
  partAt,
  placeMark,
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
  assert.equal(nearestPlace([245, 60], [0, 56, 250, 830]), "top-right");
  assert.equal(nearestPlace([125, 400], [0, 56, 250, 830]), "center");
});

test("a click puts a mark on the part; a drag or nothing under it, on pixels", () => {
  let r = placeMark([], "number", [245, 60], [245, 60], parts);
  assert.deepEqual(r.marks, [{ kind: "number", n: 1, on: { label: "Files" }, place: "top-right" }]);
  assert.equal(r.select, 0);
  r = placeMark(r.marks, "number", [1000, 800], [1000, 800], parts);
  assert.deepEqual(r.marks[1], { kind: "number", n: 2, at: [1000, 800] });
  r = placeMark(r.marks, "letter", [640, 80], [640, 80], parts);
  assert.deepEqual(r.marks[2], { kind: "letter", n: "A", on: { help: "run-cell" }, place: "center" });
  r = placeMark(r.marks, "box", [700, 300], [900, 400], parts);
  assert.deepEqual(r.marks[3], { kind: "box", rect: [700, 300, 200, 100] });
  const none = placeMark(r.marks, "box", [1000, 800], [1000, 800], parts);
  assert.equal(none.marks.length, 4);
  assert.match(none.note ?? "", /drag to mark an area/);
  r = placeMark(r.marks, "text", [640, 80], [640, 80], parts);
  assert.deepEqual(r.marks[4], { kind: "text", on: { help: "run-cell" }, side: "right", text: "Callout" });
  assert.equal(nextLabel(r.marks, "number"), 3);
  assert.equal(nextLabel(r.marks, "letter"), "B");
});

test("focus gathers parts in one mark; an arrow waits for its end", () => {
  let r = placeMark([], "focus", [20, 500], [20, 500], parts);
  r = placeMark(r.marks, "focus", [640, 80], [640, 80], parts);
  assert.deepEqual(r.marks, [{ kind: "focus", on: [{ label: "Files" }, { help: "run-cell" }] }]);
  const first = placeMark(r.marks, "arrow", [1000, 800], [1000, 800], parts);
  assert.equal(first.marks.length, 1);
  assert.deepEqual(first.arrowFrom, [1000, 800]);
  const second = placeMark(first.marks, "arrow", [640, 80], [640, 80], parts, first.arrowFrom);
  assert.deepEqual(second.marks[1], { kind: "arrow", from: [1000, 800], to: { help: "run-cell" } });
  assert.equal(second.arrowFrom, null);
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
  assert.deepEqual(putOnPart(m, parts[1]), {
    kind: "number",
    n: 1,
    on: { help: "run-cell" },
    place: "top-right",
    legend: "Open the script.",
  });
  const box: Mark = { kind: "box", on: { label: "Files" } };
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
