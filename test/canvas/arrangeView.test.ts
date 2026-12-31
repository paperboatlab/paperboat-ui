// After an Arrange the view is fitted only where a drawing that was all in view no longer is (arrangeView.page.tsx). In a
// browser; skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

const VIEW = `document.querySelector(".react-flow__viewport").style.transform`;

test("Arrange fits the view only where it pushed a drawing out of it", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const chrome = await openChromium("arrange-view", { width: 800, height: 600 });
  try {
    const url = await chrome.bundle("test/canvas/arrangeView.page.tsx");
    const open = async () => {
      await chrome.navigate(url);
      assert.ok(await chrome.until(`document.querySelectorAll(".react-flow__node").length >= 2 && !!window.arrange`));
      await sleep(200); // the blocks are measured
    };
    const arrange = async (x: number) => {
      const before = await chrome.ev<string>(VIEW);
      await chrome.ev(`window.arrange(${x})`);
      await sleep(500);
      return (await chrome.ev<string>(VIEW)) !== before;
    };

    await open();
    assert.equal(await arrange(300), false, "still all in view: the view stays; a hidden block doesn't count");

    await open();
    assert.equal(await arrange(900), true, "pushed out of it: fitted");
    assert.ok(
      await chrome.until(`[...document.querySelectorAll(".react-flow__node:not([style*='hidden'])")].every((n) => {
        const b = n.getBoundingClientRect(), all = document.querySelector(".react-flow").getBoundingClientRect();
        return b.left >= all.left && b.right <= all.right;
      })`),
      "all of it shows again",
    );

    // a drawing the user has part of out of view is left where it is
    await open();
    await chrome.ev("window.pan(-200)");
    await sleep(100);
    assert.equal(await arrange(900), false, "not all in view before: the view is the user's");
  } finally {
    await chrome.close();
  }
});
