import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// The start screen in Chromium (splash.page.tsx): a long reason why a runtime can't start wraps, so all of it shows
// (paperboat-ui#453: one line of 420 px cut it off before the words that help).
// SPLASH_SHOTS=<dir> saves the light and dark screenshots.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("splash", { width: 900, height: 640 });
  url = await page.bundle("test/splash.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
  cpSync("src/marks", join(page.dir, "marks"), { recursive: true }); // the mark, beside the page as an app serves it
});
after(() => page?.close());

test("the reason a runtime can't start shows whole, on a wide window and a narrow one", options, async () => {
  for (const [theme, width] of [
    ["light", 900],
    ["dark", 900],
    ["light", 360],
  ] as const) {
    await page.resize(width, 640);
    await page.navigate(`${url}?theme=${theme}`);
    await page.until('!!document.querySelector(".splash-detail")');
    await page.settle();
    const d = await page.ev<{ cut: number; lines: number; left: number; right: number }>(`(() => {
      const p = document.querySelector(".splash-detail"), b = p.getBoundingClientRect();
      return { cut: p.scrollWidth - p.clientWidth, left: b.left, right: b.right,
        lines: Math.round(b.height / parseFloat(getComputedStyle(p).lineHeight)) };
    })()`);
    assert.equal(d.cut, 0, `${theme} ${width}: nothing is cut off`);
    assert.ok(d.lines > 1, `${theme} ${width}: it wraps (${d.lines} line)`);
    assert.ok(d.left >= 0 && d.right <= width, `${theme} ${width}: inside the window`);
    page.save("SPLASH_SHOTS", `splash-${theme}-${width}`, await page.shot());
  }
});
