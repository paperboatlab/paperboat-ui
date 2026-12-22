import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

test("a banner is one line over the text, its keys under the words when narrow; float sits at the window's foot", {
  skip: NO_CHROMIUM,
}, async () => {
  const page = await openChromium("banner", { width: 700, height: 420 });
  try {
    await page.resize(700, 420);
    const url = await page.bundle("test/banner.page.tsx");
    type Box = { left: number; top: number; right: number; bottom: number };
    const look = async (width: number) => {
      await page.navigate(`${url}?width=${width}`);
      await page.until(`document.querySelector("#text") !== null`);
      return page.ev<{ words: Box; keys: Box[]; strip: Box; text: Box; float: Box }>(`(() => {
        const box = (e) => e.getBoundingClientRect().toJSON();
        const strip = document.querySelector("#panel .pb-banner");
        return {
          words: box(strip.querySelector("p")),
          keys: [...strip.querySelectorAll(".key")].map(box),
          strip: box(strip),
          text: box(document.querySelector("#text")),
          float: box(document.querySelector(".pb-banner.float")),
        };
      })()`);
    };
    const wide = await look(600);
    assert.ok(
      wide.keys.every((k) => k.top < wide.words.bottom && k.left > wide.words.right),
      "one line",
    );
    assert.equal(new Set(wide.keys.map((k) => k.top)).size, 1);
    assert.ok(wide.strip.bottom <= wide.text.top, "over the text, not on it");
    const narrow = await look(280);
    assert.ok(
      narrow.keys.every((k) => k.top >= narrow.words.bottom),
      "keys under the words",
    );
    assert.ok(
      narrow.keys.every((k) => k.right <= narrow.strip.right && k.left >= narrow.strip.left),
      "none runs over",
    );
    const { float } = wide;
    assert.ok(Math.abs((float.left + float.right) / 2 - 350) < 1, "in the middle");
    assert.ok(float.bottom > 380 && float.bottom <= 420 && float.bottom - float.top < 50, "one line at the foot");
    // the apps' body type, whatever the page it is on has
    assert.equal(
      await page.ev(
        `(({ fontFamily, fontSize }) => fontSize + " " + fontFamily.split(",")[0])(getComputedStyle(document.querySelector(".pb-banner.float")))`,
      ),
      '13px "Schibsted Grotesk"',
    );
  } finally {
    await page.close();
  }
});
