import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { blockClasses, blockTag } from "../../src/canvas/faces.ts";

const read = (f: string) => fs.readFileSync(new URL(`../../src/canvas/${f}`, import.meta.url), "utf8");

test("the head says what is happening, else what the block is", () => {
  assert.equal(blockTag({ kind: "function" }), "fn");
  assert.equal(blockTag({ kind: "source" }), "source");
  assert.equal(blockTag({ kind: "function", step: true }), "step");
  assert.equal(blockTag({ kind: "function", linked: true }), "linked");
  assert.equal(
    blockTag({ kind: "function", linked: true, state: "running" }),
    "running",
    "a state wins over what it is",
  );
  assert.equal(blockTag({ kind: "function", state: "failed", commented: "out" }), "// commented");
  assert.equal(blockTag({ kind: "function", commented: "through" }), "// bypass");
  assert.equal(blockTag({ kind: "function", object: "joint" }), "joint");
  assert.equal(blockTag({ kind: "function", group: "story" }), "story");
});

test("the card's look follows its state", () => {
  assert.equal(blockClasses({ kind: "function", linked: true, selected: true }), "block kind-function linked selected");
  assert.equal(blockClasses({ kind: "function", object: "joint" }), "block kind-function object joint");
  assert.match(blockClasses({ kind: "monitor", state: "running" }), /\brunning\b/);
});

test("the faces follow the rebrand", () => {
  const css = read("canvas.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(
    css,
    /\.block\.selected \{ outline: var\(--select-outline\); outline-offset: var\(--select-offset\)/,
    "selection is the selection token",
  );
  assert.match(
    fs.readFileSync(new URL("../../src/tokens.css", import.meta.url), "utf8"),
    /--select-outline: 1\.5px solid var\(--accent\)/,
    "selection is a thin accent outline",
  );
  assert.match(css, /--xy-edge-stroke-selected: var\(--accent\)/, "a selected wire takes the accent");
  assert.match(
    css,
    /\.react-flow__edge\.selected \.react-flow__edge-path:not\(\.wire-branching\) \{ stroke-width: 2px/,
    "a selected wire is 2 px",
  );
  assert.match(css, /\.react-flow__edge\.selected \.wire-arrow \{ fill: var\(--accent\)/, "its arrow takes the accent");
  assert.match(css, /\.wire-bend \{[^}]*border: 1\.5px solid var\(--accent\)/, "its handle is in the accent");
  assert.match(css, /\.compact-block:hover \.plate \{ border-color: var\(--line-ink\)/, "hover is ink, not the accent");
  assert.doesNotMatch(css, /\.block-progress/, "a running block has no progress bar");
  assert.match(css, /\.block\.linked \{ border-top: 3px solid var\(--line-ink\)/, "a linked block carries the ink bar");
  assert.match(css, /\.block\.missing \{ border: 1\.5px dashed var\(--danger\)/, "missing is dashed red");
  const card = read("BlockCard.tsx");
  assert.match(card, /state === "running" && <Spinner/, "running shows the spinner in the head");
  assert.match(card, /<Icon name="a-station"/, "a linked block shows the station mark from the registry");
  assert.doesNotMatch(card, /✎/, "icons from the registry, not text glyphs");
});

test("a running plate is outlined; the canvas tools are round keys from the registry", () => {
  const css = read("canvas.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.match(css, /\.compact-block\.running \.plate \{ border-color/, "CompactBlock's class is its word");
  const tools = read("CanvasTools.tsx");
  for (const icon of ["question", "zoom-out", "zoom-in", "screen-full"])
    assert.match(tools, new RegExp(`icon="${icon}"`));
});
