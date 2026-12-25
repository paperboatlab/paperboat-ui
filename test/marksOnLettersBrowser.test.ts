// A combining mark stands on its letter: ẋ, q̇ and x̂ are written so (there is no single character for them).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

test("a mark stands over its letter in the interface's face, not beside it", { skip: NO_CHROMIUM }, async () => {
  const page = await openChromium("marks-on-letters", { width: 500, height: 300 });
  try {
    await page.navigate(await page.bundle("test/marksOnLetters.page.ts"));
    // How far the mark's ink is from the middle of the letter's, in letter widths
    const off = await page.ev<Record<string, number>>(`(async () => {
      const font = '100px "Schibsted Grotesk", sans-serif';
      await document.fonts.load(font);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 300;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      const columns = (text, top, bottom) => {
        ctx.clearRect(0, 0, 300, 300);
        ctx.font = font;
        ctx.fillText(text, 100, 200);
        const { data } = ctx.getImageData(0, top, 300, bottom - top);
        const at = [];
        for (let i = 3; i < data.length; i += 4) if (data[i] > 128) at.push(((i - 3) / 4) % 300);
        return [Math.min(...at), Math.max(...at)];
      };
      const out = {};
      for (const [name, text] of [["dot", "x\\u0307"], ["hat", "x\\u0302"]]) {
        const [a, b] = columns(text, 160, 300);
        const [c, d] = columns(text, 0, 135);
        out[name] = Math.abs((c + d) / 2 - (a + b) / 2) / (b - a);
      }
      return out;
    })()`);
    for (const [mark, by] of Object.entries(off)) assert.ok(by < 0.25, `the ${mark} is ${by} of a letter off`);
  } finally {
    await page.close();
  }
});
