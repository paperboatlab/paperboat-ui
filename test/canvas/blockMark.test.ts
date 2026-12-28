// A screenshot's mark on a block holds on to the block, not to what its plate says: it stays when the value changes
// (blockMark.page.tsx). Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { describe, type Found, type Suggestion } from "../../src/annotate/anchor.ts";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

test("a mark on a block stays when the block's value changes", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const chrome = await openChromium("block-mark", { width: 700, height: 400 });
  try {
    await chrome.navigate(await chrome.bundle("test/canvas/blockMark.page.tsx"));
    assert.ok(await chrome.until(`document.querySelectorAll(".plate").length === 2`), "two plates");
    // React Flow keeps a node hidden until it has measured it: a plate can be in the page and not be offered yet
    const blocks = `suggestInPage().filter((s) => s.tag === "div" && s.rect[2] > 40 && s.anchor.attr)`;
    assert.ok(await chrome.until(`${blocks}.length === 2`), "two blocks offered");
    const offered = () => chrome.ev<Suggestion[]>(blocks);
    const [first, second] = await offered();
    assert.deepEqual(first.anchor, { attr: "data-block=first" });
    assert.deepEqual(second.anchor, { attr: "data-block=second" }, "two blocks that say the same are still two");
    assert.equal(first.name, "Constant 5", "called what it was called");
    assert.equal(await chrome.ev(`partName(${JSON.stringify(first)})`), "Constant 5");
    assert.equal(describe(first.anchor), 'block "first"');

    await chrome.ev(`change(12345)`);
    assert.ok(await chrome.until(`!!document.querySelector('[aria-label="Constant 12345"]')`), "the new value");
    const [found] = await chrome.ev<Found[]>(`resolveInPage([${JSON.stringify(first.anchor)}])`);
    const plate = await chrome.ev<number[]>(
      `(({ x, y, width, height }) => [x, y, width, height])(document.querySelector('[data-block="first"]').getBoundingClientRect())`,
    );
    assert.deepEqual(found, { rect: plate });
    assert.equal((await offered())[0].name, "Constant 12345");
  } finally {
    await chrome.close();
  }
});
