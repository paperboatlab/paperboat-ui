// The People menu of a shared hub in headless Chromium: since when somebody is gone is there to read, not cut off
// (paperboat-ui#669), also in a narrow window.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

let page: Chromium, url: string;
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("people-menu", { width: 900, height: 400 });
  url = await page.bundle("test/peopleMenu.page.tsx", { body: "margin:0" });
});
after(() => page?.close());

// a row's words at its right, how many of them are seen (before the … of a cut), and the menu's room in the window
const ROWS = `[...document.querySelectorAll(".menu .menu-item")].map((row) => {
  const meta = row.querySelector(".menu-meta"), text = meta.firstChild, box = meta.getBoundingClientRect();
  const end = box.right - (meta.scrollWidth > meta.clientWidth ? 8 : 0), range = document.createRange();
  let seen = 0;
  for (range.setStart(text, 0); seen < text.length; seen++) {
    range.setEnd(text, seen + 1);
    if (range.getBoundingClientRect().right > end + 0.5) break;
  }
  return text.data.slice(0, seen);
})`;

test("since when somebody is gone can be read in the People menu", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const open = async (width: number) => {
    await page.resize(width, 400);
    await page.navigate(url);
    await page.click(...(await page.middle('document.querySelector("button")')));
    assert.ok(await page.until('!!document.querySelector(".menu .menu-meta")'));
    await page.settle();
    return page.ev<string[]>(ROWS);
  };
  assert.deepEqual(await open(900), ["models/pendulum.jl", "Disconnected since 14:05 · swing-up.jl", "In the hub"]);
  assert.match((await open(340))[1], /^Disconnected since 14:05/);
  const [left, right] = await page.ev<number[]>(
    '(({ left, right }) => [left, right])(document.querySelector(".menu").getBoundingClientRect())',
  );
  assert.ok(left >= 0 && right <= 340, `the menu is in the window: ${left} to ${right}`);
});
