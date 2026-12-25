// A pill in headless Chromium: it never leaves its box, ending its words with "…" where the box is too narrow for
// them, and where there is room it is as wide as its words, in tables and lists too.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };

before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("pill", { width: 1200, height: 900 });
  url = await page.bundle("test/pill.page.tsx", { body: "margin:0" });
});
after(() => page?.close());

// each case's pill: its width, the width of its words (its own box, held by nothing), and how far past its section
const MEASURE = `[...document.querySelectorAll("section")].map((s) => {
  const pill = s.querySelector(".pill"), said = pill.querySelector(".pill-room > span:not([aria-hidden])");
  const box = pill.getBoundingClientRect();
  pill.style.cssText = "min-width:max-content;max-width:none;flex:none";
  const free = pill.getBoundingClientRect();
  pill.style.cssText = "";
  return {
    case: s.dataset.case,
    width: box.width,
    words: free.width,
    past: box.right - s.getBoundingClientRect().right,
    cut: said.scrollWidth > said.clientWidth && getComputedStyle(said).textOverflow === "ellipsis",
    taller: box.height - free.height,
  };
})`;
type Seen = { case: string; width: number; words: number; past: number; cut: boolean; taller: number };

async function at(width: number) {
  await page.navigate(`${url}?w=${width}`);
  await page.until('!!document.querySelector("[data-case=bar] .pill")');
  await page.ev("document.fonts.ready.then(() => true)");
  return page.ev<Seen[]>(MEASURE);
}

test("where there is room every pill is as wide as its words", options, async () => {
  for (const p of await at(900)) {
    assert.ok(Math.abs(p.width - p.words) < 0.5, `${p.case}: ${p.width} for words ${p.words}`);
    assert.equal(p.cut, false, p.case);
  }
});

test(
  "in a narrow box a pill stays inside it and ends with …, a table, a list and a bar keep it whole",
  options,
  async () => {
    const seen = await at(200);
    for (const p of seen.filter((s) => ["card", "block", "column"].includes(s.case))) {
      assert.ok(p.words > p.width, `${p.case}: the box is narrower than the words`);
      assert.ok(p.past < 0.5, `${p.case}: ${p.past} px past its box`);
      assert.equal(p.cut, true, p.case);
      assert.equal(p.taller, 0, `${p.case}: one line still`);
    }
    // the words beside it give way, or the table is wider than its box: never the pill
    for (const p of seen.filter((s) => !["card", "block", "column"].includes(s.case)))
      assert.ok(Math.abs(p.width - p.words) < 0.5, `${p.case}: ${p.width} for words ${p.words}`);
  },
);
