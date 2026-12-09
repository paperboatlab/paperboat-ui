// Code highlighted outside an editor (a note's snippet in Malachite): the editor's own tokens and colours. In jsdom.
import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><p>", { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document });
const { highlightRanges } = await import("../../src/editor/highlight.ts");
const { highlightStyleOf, paletteOf } = await import("../../src/editor/themes/index.ts");
const { python, julia, plaintext } = await import("../../src/editor/lang/index.ts");

test("highlightRanges: the editor's tokens and classes for a language's code, its CSS in the page", () => {
  const p = paletteOf("fleet", "light"),
    code = "x = 42  # the answer\nprint('hi')\n";
  const r = highlightRanges(code, python, p),
    cls = (s: string) => r.find((t) => code.slice(t.from, t.to) === s)?.cls;
  assert.ok(cls("42") && cls("# the answer") && cls("'hi'"), JSON.stringify(r));
  assert.notEqual(cls("42"), cls("# the answer"), "a number and a comment coloured apart");
  const css = [...document.querySelectorAll("style")].map((s) => s.textContent).join("\n");
  assert.ok(
    css.includes(cls("42")!.split(" ")[0]) && css.includes(p.number),
    "the style's CSS mounted, the palette's number colour",
  );
  assert.equal(highlightStyleOf(p), highlightStyleOf(paletteOf("fleet", "light")), "one style per palette");
  assert.ok(highlightRanges("function f(x)\n  x + 1\nend\n", julia, p).length > 0, "Julia too");
  assert.deepEqual(highlightRanges("anything", plaintext, p), [], "plain text: nothing");
});
