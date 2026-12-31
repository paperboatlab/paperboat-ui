import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// At 75 or 125 % in a browser tab a place measured on the screen isn't the page's (paperboat-ui#1033): a mark put by
// `placeIn` stands beside its block at each scale. Uncorrected, the mark of block 9 stood beside block 7 or 11.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("placeIn", { width: 800, height: 900 });
  url = await page.bundle("test/placeIn.page.tsx", { body: "margin:0" });
});
after(() => page?.close());

for (const scale of [0.75, 1, 1.25]) {
  test(`placeIn puts a mark beside its block at ${scale * 100} %`, options, async () => {
    await page.navigate(`${url}?scale=${scale}`);
    await page.until('!!document.querySelector("#mark")?.style.top');
    await page.settle();
    const off = await page.ev<{ top: number; left: number }>(`(() => {
      const block = document.getElementById("block-9").getBoundingClientRect();
      const mark = document.getElementById("mark").getBoundingClientRect();
      return { top: mark.top - block.top, left: mark.right - block.left };
    })()`);
    assert.ok(Math.abs(off.top) < 1, `${off.top} px below or above its block`);
    assert.ok(off.left <= 0 && off.left > -20, `${off.left} px from its block`);
  });
}
