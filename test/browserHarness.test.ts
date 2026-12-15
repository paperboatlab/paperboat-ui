// The browser tests' harness (test/browser.ts): where it looks for a Chromium, and the keys it presses for a command.
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromiumCandidates, CTRL, META, MOD } from "./browser.ts";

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
