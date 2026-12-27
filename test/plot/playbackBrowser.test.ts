// usePlayClock in Chromium (playback.page.tsx): a step a frame while it plays, none once stopped, and a page that stood
// still for a second (as a tab that was away) goes on by a quarter of one, not by all it missed. Skipped where no
// Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("usePlayClock: a step a frame, a quarter second at most, none once stopped", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const chrome = await openChromium("play-clock", { width: 400, height: 300 });
  const { ev } = chrome;
  try {
    await chrome.navigate(await chrome.bundle("test/plot/playback.page.tsx"));
    assert.ok(await chrome.until("window.steps?.length > 5"), "the clock");
    await ev("(() => { const until = performance.now() + 1000; while (performance.now() < until); })()");
    await sleep(300);
    assert.equal(await ev("Math.max(...window.steps)"), 0.25);
    assert.ok(await ev("window.steps.every((s) => s >= 0)"));
    await ev("window.halt()");
    await sleep(100);
    const count = await ev<number>("window.steps.length");
    await sleep(200);
    assert.equal(await ev("window.steps.length"), count);
  } finally {
    await chrome.close();
  }
});
