// The browser tests' harness (test/browser.ts): where it looks for a Chromium, the keys it presses for a command, and
// where it says an element is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromiumCandidates, CTRL, META, MOD, NO_CHROMIUM, openChromium } from "./browser.ts";

test("a Mac's Chrome and Chromium are found in /Applications, after CHROME and the path (paperboat-ui#245)", () => {
  const mac = chromiumCandidates("darwin", "/my/chrome");
  assert.equal(mac[0], "/my/chrome", "CHROME first");
  assert.ok(mac.includes("google-chrome"), "the path's names too");
  assert.ok(mac.includes("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"));
  assert.ok(mac.includes("/Applications/Chromium.app/Contents/MacOS/Chromium"));
  assert.ok(!chromiumCandidates("linux", undefined).some((b) => b?.startsWith("/Applications/")), "only on a Mac");
});

test("a command is pressed with ⌘ on a Mac and Ctrl elsewhere", () => {
  assert.equal(MOD, process.platform === "darwin" ? META : CTRL);
});

test("an element's middle is told once it shows and stands still, not where it was first drawn", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const chrome = await openChromium("harness-middle", { width: 400, height: 300 });
  try {
    // as a canvas draws a block: hidden at one place, then at its own, then shown; and here a slide at the end
    const page = `<style>
        body { margin: 0; }
        b { position: absolute; left: 10px; top: 10px; width: 40px; height: 20px; visibility: hidden; }
        b.there { left: 100px; top: 60px; }
        b.shown { visibility: visible; }
        b.slid { translate: 50px 0; transition: translate 200ms linear; }
      </style><b></b><script>
        const later = (ms, name) => setTimeout(() => document.querySelector("b").classList.add(name), ms);
        later(150, "there"), later(300, "shown"), later(300, "slid");
      </script>`;
    await chrome.navigate(`data:text/html,${encodeURIComponent(page)}`);
    assert.deepEqual(await chrome.middle(`document.querySelector("b")`), [170, 70]);
  } finally {
    await chrome.close();
  }
});
