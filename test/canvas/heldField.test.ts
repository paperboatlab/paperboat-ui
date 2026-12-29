// A field on a block keeps the cursor while the canvas is given its blocks anew (heldField.page.tsx), also where the
// computer measures them frames later. Skipped where no Chromium is installed (CHROME names one).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

test("a field on a block keeps the cursor while the canvas is given the block anew", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const chrome = await openChromium("held-field", { width: 700, height: 500 });
  try {
    await chrome.navigate(await chrome.bundle("test/canvas/heldField.page.tsx"));
    const NODE = `document.querySelector(".react-flow__node")`;
    assert.ok(
      await chrome.until(`!!${NODE} && getComputedStyle(${NODE}).visibility === "visible"`),
      "waited for the block",
    );
    // As on a slow computer: the block is measured some frames after it is given, not before the next one.
    await chrome.ev(`(() => {
      const observe = ResizeObserver.prototype.observe;
      ResizeObserver.prototype.observe = function (target, options) {
        setTimeout(() => observe.call(this, target, options), 200);
      };
      window.seen = [];
      const field = document.querySelector("textarea");
      field.focus();
      field.addEventListener("blur", () => window.seen.push("blur"));
      new MutationObserver(() => window.seen.push(${NODE}.style.visibility))
        .observe(${NODE}, { attributeFilter: ["style"] });
      document.querySelector("button").click();
    })()`);
    assert.ok(await chrome.until(`window.seen.includes("hidden")`), "the canvas hid the block");
    assert.ok(await chrome.until(`${NODE}.style.visibility === "visible"`), "waited for it to be measured");
    assert.deepEqual(await chrome.ev(`[window.seen.includes("blur"), document.activeElement.tagName]`), [
      false,
      "TEXTAREA",
    ]);
  } finally {
    await chrome.close();
  }
});
