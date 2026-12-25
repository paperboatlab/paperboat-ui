// A class's long name wraps in Help, so its page has no scroll bar across. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

test("a long class name wraps in Help: no scroll bar across", { skip: NO_CHROMIUM, timeout: 60_000 }, async () => {
  const page = await openChromium("help-names");
  try {
    const url = await page.bundle("test/helpNames.page.ts");
    await page.resize(800, 500);
    await page.navigate(url);
    await page.until('!!document.querySelector(".help-page h2")');
    const [wide, room] = await page.ev<number[]>(
      '((p) => [p.scrollWidth, p.clientWidth])(document.querySelector(".help-page"))',
    );
    assert.ok(wide <= room, `the page is ${wide} px wide in ${room} px`);
  } finally {
    await page.close();
  }
});
