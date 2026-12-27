// The browser tests' harness (test/browser.ts): where it looks for a Chromium, the keys it presses for a command, where
// it says an element is, and what its waits do when the page moves under them.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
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

test("a wait whose page moves itself on asks the page that came; any other error still fails", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const chrome = await openChromium("harness-moved", { width: 400, height: 300 });
  try {
    const [here, there] = ["here", "there"].map((name) => {
      writeFileSync(join(chrome.dir, `${name}.html`), name === "there" ? "<b>there</b>" : "here");
      return pathToFileURL(join(chrome.dir, `${name}.html`)).href;
    });
    // each question itself sends the page on, so it is unanswered when the page goes
    const moveOn = `(window.moving ||= (location.assign(${JSON.stringify(there)}), true))`;
    await chrome.navigate(here);
    assert.ok(await chrome.until(`document.querySelector("b") ? true : (${moveOn}, new Promise(() => {}))`));
    await chrome.navigate(here);
    await chrome.middle(`document.querySelector("b") ?? (${moveOn}, null)`);
    await assert.rejects(chrome.until("nobody()"), /nobody is not defined/);
    // and a page that never stands still
    await assert.rejects(chrome.until("new Promise(() => location.reload())"), /navigated or closed/);
  } finally {
    await chrome.close();
  }
});
