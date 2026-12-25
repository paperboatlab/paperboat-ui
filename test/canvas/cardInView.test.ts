// A plate's card that opens at the canvas's edge comes whole into view (cardInView.page.tsx): the canvas moves as little
// as it must, clear of the small map and the tools too, and not at all for a card that is whole already. In a browser; skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

const IN = `(() => {
  const box = (s) => document.querySelector(s)?.getBoundingClientRect(), card = box(".block-float"), all = box(".react-flow");
  const fixed = [...document.querySelectorAll(".react-flow__panel:not(.react-flow__attribution)")];
  return !!card && card.left >= all.left && card.right <= all.right && card.top >= all.top && card.bottom <= all.bottom &&
    fixed.length === 2 && fixed.map((e) => e.getBoundingClientRect())
      .every((f) => card.right <= f.left || card.left >= f.right || card.bottom <= f.top);
})()`;
const MOVED = `document.querySelector(".react-flow__viewport").style.transform`;

test("a card that opens at the canvas's edge is shown whole", { skip: NO_CHROMIUM, timeout: 60_000 }, async () => {
  const chrome = await openChromium("card-in-view", { width: 800, height: 600 });
  try {
    for (const id of [
      "middle",
      "top left",
      "bottom right",
      "off the left",
      "over the map",
      "left of the map",
      "over the tools",
    ]) {
      await chrome.navigate(await chrome.bundle("test/canvas/cardInView.page.tsx"));
      const plate = `document.querySelector(".react-flow__node[data-id='${id}'] .plate")`;
      assert.ok(await chrome.until(`!!${plate}`), id);
      const before = await chrome.ev<string>(MOVED);
      await chrome.ev(`${plate}.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))`);
      assert.ok(await chrome.until(IN), `${id}: the card is cut by the canvas's edge or under what is fixed there`);
      if (id !== "middle") continue;
      await new Promise((done) => setTimeout(done, 300)); // longer than the canvas takes to move
      assert.equal(await chrome.ev(MOVED), before, "a card in view moves nothing");
    }
  } finally {
    await chrome.close();
  }
});
