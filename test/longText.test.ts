// Long text in a search row and a menu item's reason (articula#208, articula#209; paperboat 0.3.0 release QA): a row's
// text ends in "…" inside the box, and a disabled item's reason is whole, never cut mid-word. The layout itself is
// checked in demo/parts.html (`?add` opens quick add; the run notch's ⋯), light and dark.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";

const css = (f: string) =>
  fs.readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("a search row's text never widens the row: it ends in an ellipsis (articula#208)", () => {
  const ui = css("ui.css");
  assert.match(ui, /\.search-row \{[^}]*grid-template-columns: 22px minmax\(0, 1fr\) auto;/);
  assert.match(
    ui,
    /\.search-row > :nth-child\(2\) \{[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;[^}]*white-space: nowrap;/,
  );
});

test("a menu item's reason is whole: it wraps, never cut (articula#209)", () => {
  const ws = css("workspace/workspace.css");
  // a meta is a block, so its ellipsis shows (`.menu-item > span` is a flex box, which ignores text-overflow)
  assert.match(ws, /\.menu-item \.menu-meta \{[^}]*display: block;/);
  const why = ws.match(/\.menu-item \.menu-meta\.why \{([^}]*)\}/);
  assert.ok(why, "a rule for a reason");
  assert.match(why[1], /white-space: normal;/);
  assert.match(why[1], /overflow: visible;/);
  assert.match(why[1], /max-width: 240px;/);
});
