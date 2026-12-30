// A shared hub's window in headless Chromium: it stays inside the tab, wide and narrow, scrolls what does not fit and
// never sideways.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };

before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("hub-window", { width: 1100, height: 760 });
  // every app sizes its boxes this way
  const head = "<style>*,*::before,*::after{box-sizing:border-box}</style>";
  url = await page.bundle("test/hubWindow.page.tsx", { head, body: "margin:0" });
});
after(() => page?.close());

const MEASURE = `(() => {
  const win = document.querySelector(".pb-hub-window"), box = win.getBoundingClientRect();
  const out = document.querySelector(".detail-end button").getBoundingClientRect();
  const body = win.querySelector(".dialog-body"); // what is between the window's head and its foot
  return {
    inside: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
    sideways: [win, body].some((e) => e.scrollWidth > e.clientWidth),
    keySeen: out.bottom <= box.bottom && out.right <= box.right,
    headInLine: Math.abs(win.querySelector(".item-mark").getBoundingClientRect().left - win.querySelector(".hub-stats").getBoundingClientRect().left) < 2,
    scrolls: body.scrollHeight > body.clientHeight,
  };
})()`;

test("the window stays inside the tab and scrolls what does not fit, never sideways", options, async () => {
  for (const theme of ["light", "dark"]) {
    for (const [width, height] of [
      [1100, 760],
      [380, 560],
    ]) {
      await page.resize(width, height);
      await page.navigate(`${url}?theme=${theme}`);
      await page.until('!!document.querySelector(".hub-stats")');
      await page.ev("document.fonts.ready.then(() => true)");
      await page.settle();
      type Seen = { inside: boolean; sideways: boolean; keySeen: boolean; headInLine: boolean; scrolls: boolean };
      const { scrolls, ...seen } = await page.ev<Seen>(MEASURE);
      page.save("PB_SHOTS", `hub-window-${width}-${theme}`, await page.shot());
      assert.deepEqual(seen, { inside: true, sideways: false, keySeen: true, headInLine: true }, `${theme} ${width}`);
      if (width < 400) assert.equal(scrolls, true, "what does not fit is reached by scrolling");
    }
  }
});
