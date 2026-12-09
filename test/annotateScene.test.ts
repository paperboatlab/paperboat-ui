// The scene module (src/annotate/core.ts), moved from Shots: the scene file reads and writes exactly as Shots does
// (fixtures/scenes: Shots' example and Julix's docs/shots, each beside what Shots' own writer made of it), every
// problem is reported at once, anchors are checked and placed, and a mark whose part is gone waits instead of failing.
// Plain Node, as Shots loads it: core.ts imports no React.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  anchorKey,
  anchorProblems,
  cropRect,
  describe,
  facingPoint,
  legend,
  markAnchors,
  padRect,
  parseScene,
  placeMarks,
  placePoint,
  resolveMarks,
  SceneError,
  sceneFromText,
  sceneToml,
  suggestions,
  unionRect,
  type Rect,
} from "../src/annotate/core.ts";

const DIR = path.join(import.meta.dirname, "fixtures", "scenes");
const scenes = fs.readdirSync(DIR).filter((f) => f.endsWith(".scene.toml"));

test("every scene Shots and Julix's docs keep reads here, and writes back exactly as Shots writes it", () => {
  assert.ok(scenes.length >= 7);
  for (const f of scenes) {
    const s = sceneFromText(fs.readFileSync(path.join(DIR, f), "utf8"), f);
    const shots = fs.readFileSync(path.join(DIR, f.replace(/\.scene\.toml$/, ".shots.toml")), "utf8");
    assert.equal(sceneToml(s), shots, `${f}: the kit writes what Shots writes`);
    assert.equal(sceneToml(sceneFromText(shots, f)), shots, `${f}: and reads it back the same`);
  }
});

test("the Julix example: anchors only, the defaults left out", () => {
  const s = sceneFromText(fs.readFileSync(path.join(DIR, "run-a-cell.scene.toml"), "utf8"), "run-a-cell.scene.toml");
  assert.equal(s.app, "julix");
  assert.deepEqual(s.size, [1440, 900]);
  assert.deepEqual(s.themes, ["light", "dark"]);
  assert.equal(s.open?.launch, "julix");
  assert.ok(s.marks.every((m) => "on" in m && !("at" in m) && !("rect" in m)));
  assert.match(sceneToml(s), /\[\[mark\]\]\nkind = "number"\nn = 1\non = \{ label = "Files" \}\nplace = "top-right"/);
  assert.match(legend(s), /\.\. _run-a-cell-run-cell:\n\n\* \*\*3\*\* Run cell/);
  assert.match(legend(s, "md"), /- \*\*1\*\* Files: open the script\. \{#run-a-cell-files\}/);
});

test("every problem is reported, not only the first", () => {
  const bad = {
    app: "julix",
    open: { url: "http://x/", launch: "julix" },
    step: [{ click: { label: "A" }, press: "Enter" }, { wait: { label: "x", text: "y" } }],
    mark: [
      { kind: "number", on: { label: "Files" } },
      { kind: "arrow", from: [0, 0] },
      { kind: "box", rect: [0, 0, -5, 10] },
      { kind: "sticker" },
      { kind: "focus", on: [{ lines: [24, 19] }] },
      { kind: "text", on: { label: "Run" }, side: "inside" },
      { kind: "number", n: 1, on: { label: "x", colour: "red" } },
    ],
  };
  const e = (() => {
    try {
      parseScene(bad);
    } catch (e) {
      return e as SceneError;
    }
  })();
  assert.ok(e instanceof SceneError);
  const all = e.problems.join("\n");
  for (const want of [
    "open: give url",
    "step 1: a step does one of",
    "step 2 (wait): an anchor names one of",
    "mark 1 (number): n must be",
    "mark 2 (arrow): needs to",
    "mark 3 (box): rect must be",
    "mark 4: kind is one of",
    "mark 5 (focus) on[1]: lines is",
    "mark 6 (text): text must be",
    "mark 6 (text): side is one of",
    "mark 7 (number) on: an anchor does not take colour",
  ])
    assert.ok(all.includes(want), `missing: ${want}\n${all}`);
  assert.throws(() => parseScene({ app: "julix", mark: [{ kind: "box", on: { label: "x" } }] }), /needs \[open\]/);
  assert.throws(() => sceneFromText("app = ", "x.scene.toml"), /not valid TOML/);
  assert.equal(parseScene({ app: "julix", name: "s", raw: "s-{theme}.webp" }, "/a/b/s.scene.toml").name, "s");
});

test("anchors: checked, named, keyed; the geometry from a box to a mark", () => {
  assert.deepEqual(anchorProblems({ lines: [19, 24], in: { label: "Script" }, nth: 1, pad: [4, 0] }, "x"), []);
  assert.match(anchorProblems({ label: "a", css: "b" }, "x")[0], /it has css and label/);
  assert.equal(describe({ lines: [19, 24], in: { label: "Script" } }), 'lines 19–24 in label "Script"');
  assert.equal(anchorKey({ text: "a", in: { label: "b" } }), anchorKey({ in: { label: "b" }, text: "a", pad: 4 }));
  const r: Rect = [100, 200, 40, 20];
  assert.deepEqual(placePoint(r, "bottom-right"), [140, 220]);
  assert.deepEqual(facingPoint(r, [0, 210], 5), [95, 210]);
  assert.deepEqual(padRect(r, [4, 0]), [96, 200, 48, 20]);
  assert.deepEqual(unionRect([r, [0, 0, 10, 10]]), [0, 0, 140, 220]);
});

test("the marks on their parts; a mark whose part is gone waits, and says which", () => {
  const s = parseScene({
    app: "julix",
    name: "t",
    open: { launch: "julix" },
    mark: [
      { kind: "crop", on: { help: "console" } },
      { kind: "number", n: 1, on: { label: "Files" }, place: "top-right" },
      { kind: "box", on: { label: "Run cell" } },
      { kind: "arrow", from: [10, 10], to: { label: "Run cell" } },
    ],
  });
  const boxes = new Map<string, Rect>([
    [anchorKey({ help: "console" }), [0, 600, 1440, 300]],
    [anchorKey({ label: "Files" }), [0, 56, 250, 830]],
  ]);
  assert.throws(() => resolveMarks(s, boxes, { gap: 0 }), /label "Run cell" was not resolved/);
  const placed = placeMarks(s, boxes, 0);
  assert.deepEqual(placed[1].drawn, { kind: "number", n: "1", at: [250, 56] });
  assert.deepEqual(placed[2].missing, [{ label: "Run cell" }]);
  assert.deepEqual(placed[3].missing, [{ label: "Run cell" }]);
  assert.deepEqual(markAnchors(s.marks[3]), [{ label: "Run cell" }]);
  const drawn = placed.flatMap((p) => (p.drawn ? [p.drawn] : []));
  assert.deepEqual(cropRect(drawn, [1440, 900]), [0, 600, 1440, 300], "the export is cut to the crop");
  assert.deepEqual(cropRect([], [1440, 900]), [0, 0, 1440, 900]);
});

test("what the page offers: each part once, by the first anchor that names it alone", () => {
  const cands = [
    { anchors: [{ label: "Files" }, { text: "Files" }], rect: [0, 0, 100, 400] as Rect, tag: "section" },
    {
      anchors: [{ text: "Run" }, { text: "Run", in: { label: "Files" } }],
      rect: [5, 5, 30, 20] as Rect,
      tag: "button",
    },
  ];
  const found = [
    { rect: [0, 0, 100, 400] as Rect },
    { rect: [0, 0, 100, 400] as Rect },
    { error: "2 elements match" },
    { rect: [5, 5, 30, 20] as Rect },
  ];
  assert.deepEqual(
    suggestions(cands, found).map((s) => s.anchor),
    [{ label: "Files" }, { text: "Run", in: { label: "Files" } }],
  );
});
