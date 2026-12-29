import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// A workbench (the image editor over a note) sits under the window's bar, as the screenshot's window does, so the
// window keys that float over every scrim at the bar's end never cover its head (its note and ×). Skipped where no
// Chromium is installed.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("full-dialog-keys", { width: 1000, height: 400 });
  url = await page.bundle("test/fullDialogKeys.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
});
after(() => page?.close());

const MEASURE = `(() => {
  const r = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
  const keys = document.querySelector(".window-keys");
  return { dialog: r(document.querySelector(".dialog.workbench")), head: r(document.querySelector(".dialog.workbench > .dialog-head")), keys: keys ? r(keys) : null };
})()`;
type Rect = { left: number; right: number; top: number; bottom: number };
const overlap = (a: Rect, b: Rect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test(
  "a workbench is clear of the window keys, wide or narrow, and still takes the room under the bar",
  options,
  async () => {
    for (const [width, height] of [
      [1000, 400],
      [720, 300],
    ]) {
      await page.resize(width, height);
      await page.navigate(url);
      await page.until('!!(document.querySelector(".dialog.workbench") && document.querySelector(".window-keys"))');
      await sleep(400);
      const m = await page.ev<{ dialog: Rect; head: Rect; keys: Rect }>(MEASURE);
      assert.equal(overlap(m.head, m.keys), false, `${width} px: the head is under the keys`);
      assert.equal(overlap(m.dialog, m.keys), false, `${width} px: the dialog is under the keys`);
      assert.ok(m.dialog.bottom > height - 20 && m.dialog.right > width - 20, `${width} px: it takes the room`);
    }
  },
);
