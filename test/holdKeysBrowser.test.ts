import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

// holdKeys with a real composition in Chromium (holdKeys.page.ts, malachite#537): words composed before the hold's own
// field has the focus reach the new note once, and the old one never, whether a key came before them (an input method's)
// or none did (dictation). Skipped where no Chromium is installed (CHROME names one).
test("words composed as soon as the hold starts go to the new note only, and once", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const page = await openChromium("hold-keys");
  try {
    const url = await page.bundle("test/holdKeys.page.ts");
    for (const keyed of [true, false]) {
      await page.navigate(url);
      await page.ev("start()");
      for (const text of ["に", "にほ", "日本"]) {
        if (keyed)
          await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Process", windowsVirtualKeyCode: 229 });
        const at = text.length;
        await page.send("Input.imeSetComposition", { text, selectionStart: at, selectionEnd: at });
      }
      await page.send("Input.insertText", { text: "日本語" });
      await page.key("b");
      assert.deepEqual(await page.ev("ready()"), ["old note", "日本語b"], keyed ? "after a key" : "without a key");
    }
  } finally {
    await page.close();
  }
});
