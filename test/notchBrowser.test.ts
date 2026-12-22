import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

test("the notch at rest grows with its key's words and shrinks back", { skip: NO_CHROMIUM }, async () => {
  const page = await openChromium("notch-peek", { width: 700, height: 420 });
  try {
    await page.resize(700, 420);
    await page.navigate(await page.bundle("test/notchPeek.page.tsx"));
    // the resting shape as drawn (the outline runs a fillet past it each side), and the key in it
    const measure = async (text: string) => {
      await page.ev(`window.say(${JSON.stringify(text)})`);
      await page.until(`document.querySelector(".notch-peek")?.textContent === ${JSON.stringify(text)}`);
      await page.settle();
      return page.ev<{ shape: number[]; key: number[]; drawn: number }>(`(() => {
        const sides = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; };
        return {
          shape: sides(document.querySelector(".notch-peek")),
          key: sides(document.querySelector(".notch-key")),
          drawn: document.querySelector(".notch-edge").getBBox().width,
        };
      })()`);
    };
    const short = await measure("balanced");
    assert.equal(short.shape[1] - short.shape[0], 132);
    for (const text of ["text doesn't parse", "Re-simulate · 3 parameters changed", "balanced"]) {
      const { shape, key, drawn } = await measure(text);
      assert.ok(key[0] >= shape[0] + 12 && key[1] <= shape[1] - 12, `${text}: ${key} inside ${shape}`);
      assert.ok(Math.abs(drawn - (shape[1] - shape[0]) - 16) < 1.5, `${text}: the outline is as wide, ${drawn}`);
    }
    assert.equal((await measure("balanced")).drawn, short.drawn);
  } finally {
    await page.close();
  }
});
