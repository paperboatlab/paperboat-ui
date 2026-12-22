// A hub's head and counts in a narrow view, in headless Chromium: the name is cut before its status is pushed out, the
// keys go under it, and the five counts make two rows.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };

before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("hub-view-parts", { width: 1200, height: 500 });
  url = await page.bundle("test/hubViewParts.page.tsx", { body: "margin:0" });
});
after(() => page?.close());

const MEASURE = `(() => {
  const box = (s) => document.querySelector(s).getBoundingClientRect();
  const name = document.querySelector(".detail-name");
  const rows = new Set([...document.querySelectorAll(".hub-stats > div")].map((d) => Math.round(d.getBoundingClientRect().top)));
  const pill = box(".detail-name-row > .pill"), line = box(".detail-name");
  return {
    statRows: rows.size,
    nameCut: name.scrollWidth > name.clientWidth,
    pillInside: pill.right <= box(".detail-head").right,
    pillOnName: Math.abs((pill.top + pill.bottom) / 2 - (line.top + line.bottom) / 2) < 3,
    keysUnder: box(".detail-end").top >= box(".detail-head-text").bottom - 1,
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
})()`;

test(
  "a narrow view cuts the name, not its status, puts the keys under it and the counts in two rows",
  options,
  async () => {
    for (const theme of ["light", "dark"]) {
      await page.resize(1200, 500);
      await page.navigate(`${url}?theme=${theme}`);
      await page.until('!!document.querySelector(".hub-stats")');
      await page.ev("document.fonts.ready.then(() => true)");
      type Seen = {
        statRows: number;
        nameCut: boolean;
        pillInside: boolean;
        pillOnName: boolean;
        keysUnder: boolean;
        overflow: boolean;
      };
      const wide = await page.ev<Seen>(MEASURE);
      assert.equal(wide.statRows, 1, `${theme}: five counts across`);
      assert.equal(wide.keysUnder, false, `${theme}: the keys beside the name`);

      await page.resize(360, 500);
      await page.settle();
      const narrow = await page.ev<Seen>(MEASURE);
      assert.deepEqual(
        narrow,
        { statRows: 2, nameCut: true, pillInside: true, pillOnName: true, keysUnder: true, overflow: false },
        theme,
      );
    }
  },
);
