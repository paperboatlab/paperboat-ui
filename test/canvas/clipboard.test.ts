// Copy and paste on the canvas (src/canvas/clipboard.ts): what is copied (the selection, a group with all it holds,
// the wires between copied blocks only) and what a paste makes of it (new ids, moved down and right, selected).
import assert from "node:assert/strict";
import { test } from "node:test";
import { copySelection, pasteClip } from "../../src/canvas/clipboard.ts";
import type { FlowNode, Wire } from "../../src/canvas/flowTypes.ts";

const block = (id: string, x: number, y: number, more: Record<string, unknown> = {}) =>
  ({
    id,
    type: "block",
    position: { x, y },
    data: { def: { type: "Gain", linked: more.linked }, params: {} },
    ...more,
  }) as unknown as FlowNode;
const group = (id: string, x: number, y: number, more: Record<string, unknown> = {}, data = {}) =>
  ({
    id,
    type: "frame",
    position: { x, y },
    data: { kind: "story", label: id, collapsed: false, seconds: 0, reset: false, size: { w: 300, h: 200 }, ...data },
    ...more,
  }) as unknown as FlowNode;
const wire = (source: string, target: string, selected = false) =>
  ({
    id: `${source}.y-${target}.u`,
    source,
    sourceHandle: "y",
    target,
    targetHandle: "u",
    type: "wire",
    selected,
  }) as Wire;

test("nothing selected, nothing copied", () => {
  assert.equal(copySelection([block("Gain-1", 0, 0)], []), null);
});

test("the selected blocks, and only the wires between two of them", () => {
  const nodes = [
    block("Gain-1", 0, 0, { selected: true }),
    block("Gain-2", 100, 0, { selected: true }),
    block("Gain-3", 200, 0),
  ];
  const clip = copySelection(nodes, [wire("Gain-1", "Gain-2"), wire("Gain-2", "Gain-3")]);
  assert.deepEqual(
    clip?.nodes.map((n) => n.id),
    ["Gain-1", "Gain-2"],
  );
  assert.deepEqual(
    clip?.edges.map((w) => w.id),
    ["Gain-1.y-Gain-2.u"],
  );
  assert.equal("selected" in (clip?.nodes[0] ?? {}), false, "its selection isn't copied");
});

test("a selected group brings everything in it, at its place in the group; a block alone comes out of its group", () => {
  const nodes = [
    group("story-1", 50, 60, { selected: true }),
    block("Gain-1", 10, 20, { parentId: "story-1" }),
    group("story-2", 500, 500),
    block("Gain-2", 5, 5, { parentId: "story-2", selected: true }),
  ];
  const clip = copySelection(nodes, []);
  const at = Object.fromEntries(clip?.nodes.map((n) => [n.id, [n.position, n.parentId]]) ?? []);
  assert.deepEqual(at, {
    "story-1": [{ x: 50, y: 60 }, undefined],
    "Gain-1": [{ x: 10, y: 20 }, "story-1"],
    "Gain-2": [{ x: 505, y: 505 }, undefined],
  });
});

test("a block that belongs to a station object isn't copied", () => {
  assert.equal(copySelection([block("Gain-1", 0, 0, { selected: true, linked: "obj" })], []), null);
});

test("a paste: fresh ids, moved by the shift, selected, the wires renamed with their blocks", () => {
  const nodes = [block("Gain-1", 0, 0, { selected: true }), block("Gain-2", 100, 0, { selected: true })];
  const edges = [wire("Gain-1", "Gain-2", true)];
  const clip = copySelection(nodes, edges);
  assert.ok(clip);
  const out = pasteClip(clip, nodes, edges, 20);
  assert.deepEqual(out.ids, ["Gain-3", "Gain-4"]);
  const pasted = out.nodes.slice(2);
  assert.deepEqual(
    pasted.map((n) => [n.id, n.position, n.selected]),
    [
      ["Gain-3", { x: 20, y: 20 }, true],
      ["Gain-4", { x: 120, y: 20 }, true],
    ],
  );
  assert.deepEqual(
    out.nodes.slice(0, 2).map((n) => n.selected),
    [false, false],
    "what was selected isn't",
  );
  assert.deepEqual(
    out.edges.map((w) => [w.id, w.source, w.target, w.selected]),
    [
      ["Gain-1.y-Gain-2.u", "Gain-1", "Gain-2", false],
      ["Gain-3.y-Gain-4.u", "Gain-3", "Gain-4", false],
    ],
  );
  assert.deepEqual(clip.nodes[0].position, { x: 0, y: 0 }, "the clip is left as it was, to paste again");
});

test("a pasted group keeps its blocks, and its outputs and ports follow their new ids", () => {
  const nodes = [
    group(
      "story-1",
      0,
      0,
      { selected: true },
      { release: [["Gain-1", "y"]], expose: [{ side: "out", to: ["Gain-1", "y"] }] },
    ),
    block("Gain-1", 10, 10, { parentId: "story-1" }),
  ];
  const clip = copySelection(nodes, []);
  assert.ok(clip);
  const out = pasteClip(clip, nodes, [], 30);
  const [g, b] = out.nodes.slice(2) as (FlowNode & { data: Record<string, unknown> })[];
  assert.deepEqual([g.id, g.position, g.selected], ["story-2", { x: 30, y: 30 }, true]);
  assert.deepEqual(
    [b.id, b.parentId, b.position, b.selected],
    ["Gain-2", "story-2", { x: 10, y: 10 }, false],
    "inside: its place in the group, not selected",
  );
  assert.deepEqual(g.data.release, [["Gain-2", "y"]]);
  assert.deepEqual(g.data.expose, [{ side: "out", to: ["Gain-2", "y"] }]);
  assert.deepEqual(out.ids, ["story-2"]);
});
