// While Help searches it does not say that nothing matches: only once the search for these words has found nothing.
// Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

test("nothing matches is said of the words searched for, once their search has ended", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const page = await openChromium("help-searching");
  try {
    await page.navigate(await page.bundle("test/helpSearching.page.ts"));
    const asked = (words: string) => page.until(`window.asked === ${JSON.stringify(words)}`);
    const says = () => page.ev<string>('document.querySelector(".help-list .help-empty")?.textContent ?? ""');
    const answer = async (titles: string[]) => {
      await page.ev(`window.answer(${JSON.stringify(titles)})`);
      await page.settle();
    };
    assert.ok(await asked(""));
    await answer([]);

    // the list is still the empty one of the last search
    await page.send("Input.insertText", { text: "zz" });
    assert.ok(await asked("zz"));
    await page.settle();
    assert.equal(await says(), "");
    await answer([]);
    assert.equal(await says(), "Nothing matches “zz”.");

    await page.send("Input.insertText", { text: "z" });
    assert.ok(await asked("zzz"));
    await page.settle();
    assert.equal(await says(), "");
    await answer(["zzz"]);
    assert.equal(await says(), "");
    assert.equal(await page.ev('document.querySelectorAll(".help-list li[role=option]").length'), 1);
  } finally {
    await page.close();
  }
});
