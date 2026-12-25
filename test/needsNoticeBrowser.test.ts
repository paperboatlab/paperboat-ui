import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// The names in what a file needs (needsNotice.page.tsx): a name and its version show whole on one line where the notice
// has room, wrap only where it hasn't, and are never cut; the rows' columns stand under each other.
// NEEDS_SHOTS=<dir> saves pictures.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("needs-notice");
  await page.resize(1040, 300);
  url = await page.bundle("test/needsNotice.page.tsx", { body: "margin:0" });
});
after(() => page?.close());

type Row = { name: string; lines: number; cut: boolean; what: number; why: number; words: number; spilt: boolean };
const read = () =>
  page.ev<{ over: number; rows: Row[] }>(`(() => {
    const notice = document.querySelector(".needs-notice");
    return {
      over: notice.scrollWidth - notice.clientWidth,
      rows: [...notice.querySelectorAll(".needs-row")].map((row) => {
        const what = row.querySelector(".needs-what"), name = what.firstElementChild, text = document.createRange();
        text.selectNodeContents(name);
        return {
          name: name.textContent,
          lines: text.getClientRects().length,
          cut: name.scrollWidth > name.clientWidth || what.scrollWidth > what.clientWidth,
          what: Math.round(what.getBoundingClientRect().x),
          why: Math.round(row.querySelector(".needs-why").getBoundingClientRect().x),
          words: Math.round(row.querySelector(".needs-why").getBoundingClientRect().width),
          spilt: [row.querySelector(".needs-why"), ...row.querySelectorAll(".key")].some(
            (e) => e.scrollHeight > e.clientHeight || e.scrollWidth > e.clientWidth,
          ),
        };
      }),
    };
  })()`);
const open = async (width: number, theme = "light") => {
  await page.navigate(`${url}?w=${width}&theme=${theme}`);
  await page.until('!!document.querySelector(".needs-row")');
  await page.ev("document.fonts.ready.then(() => true)");
  page.save("NEEDS_SHOTS", `${width}-${theme}`, await page.shot());
  return read();
};
const same = (values: number[]) => new Set(values).size === 1;

test("with room, every name is whole on one line and the columns stand under each other", options, async () => {
  for (const theme of ["light", "dark"]) {
    for (const width of [1000, 850, 700]) {
      const { over, rows } = await open(width, theme);
      assert.equal(over, 0, `${width}: nothing runs over`);
      for (const r of rows) assert.deepEqual([r.lines, r.cut, r.spilt], [1, false, false], `${width}: ${r.name}`);
      assert.ok(same(rows.map((r) => r.what)), `${width}: the names line up`);
      assert.ok(same(rows.map((r) => r.why)), `${width}: the words line up`);
    }
  }
});

test("too narrow for a name, it wraps and is never cut", options, async () => {
  for (const width of [650, 560, 520, 380, 300]) {
    const { over, rows } = await open(width);
    assert.equal(over, 0, `${width}: nothing runs over`);
    for (const r of rows) assert.equal(r.cut, false, `${width}: ${r.name} is not cut`);
    for (const r of rows) assert.ok(r.words >= 100, `${width}: the words keep a column to read in, ${r.words} px`);
    for (const r of rows) assert.equal(r.spilt, false, `${width}: ${r.name}'s words and key hold their text`);
    if (width <= 520)
      assert.deepEqual(
        rows.slice(0, 2).map((r) => r.lines),
        [1, 1],
        `${width}: room for these two`,
      );
    assert.ok(same(rows.map((r) => r.what)), `${width}: the names line up`);
  }
});
