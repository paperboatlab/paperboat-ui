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
      if (reduced) assert.equal(await page.ev("window.packedCode()"), true);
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
