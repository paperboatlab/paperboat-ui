import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

test("attached names clear wrapped text, larger runs and packed rows at different zoom levels", {
  skip: NO_CHROMIUM,
}, async () => {
  const page = await openChromium("peer-mouse", { width: 850, height: 620 });
  try {
    await page.navigate(await page.bundle("test/textPointers.page.ts"));
    for (const reduced of [false, true]) {
      await page.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: reduced ? "reduce" : "no-preference" }],
      });

      for (const dense of [true, false]) {
        const result = await page.ev(`window.exercise(${dense ? 1.25 : 1},${dense})`);
        assert.deepEqual(result, {
          frames: reduced ? 1 : 24,
          linked: true,
          instant: reduced,
          unchanged: true,
          clean: true,
        });
      }
    }
  } finally {
    await page.close();
  }
});

for (const [fixture, title] of [
  ["packedCode", "gutter names stay separate as two peers cross, reorder and leave"],
  ["contestedGap", "the second peer uses the gutter while a single line-end gap is occupied"],
  ["clipped", "a fully clipped dot loses its name and trail until it scrolls back"],
]) {
  test(title, { skip: NO_CHROMIUM }, async () => {
    const page = await openChromium("peer-mouse", { width: 850, height: 620 });
    try {
      await page.navigate(await page.bundle("test/textPointers.page.ts"));
      for (const reduced of [false, true]) {
        await page.send("Emulation.setEmulatedMedia", {
          features: [{ name: "prefers-reduced-motion", value: reduced ? "reduce" : "no-preference" }],
        });
        for (const zoom of [1, 1.25]) assert.equal(await page.ev(`window.${fixture}(${zoom})`), true);
      }
    } finally {
      await page.close();
    }
  });
}
