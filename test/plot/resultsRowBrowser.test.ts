// A results plot's row of signal keys at every width, in Chromium (resultsRow.page.tsx). Skipped where no Chromium is
// installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "../browser.ts";

let c: Chromium;
before(async () => {
  if (NO_CHROMIUM) return;
  c = await openChromium("results-row", { width: 1800, height: 700 });
  await c.navigate(await c.bundle("test/plot/resultsRow.page.tsx", { body: "margin:0" }));
  assert.ok(await c.until("typeof window.resultsSweep === 'function'"), "the page");
  await c.ev("document.fonts.ready.then(() => true)");
});
after(async () => c?.close());

const options = { skip: NO_CHROMIUM, timeout: 240_000 };
const counts = JSON.stringify(Array.from({ length: 25 }, (_, i) => i + 2));

test("2 to 26 signals from 300 to 1700 px: the row holds, and a key and N more can be pressed", options, async () => {
  assert.deepEqual(await c.ev<string[]>(`window.resultsSweep(${counts}, 300, 1700, 5)`), []);
});

test("Compare gives its words up before an Edited chip beside it is pushed out of a narrow plot", options, async () => {
  assert.deepEqual(await c.ev<string[]>(`window.resultsSweep([2, 9], 300, 460, 1, true)`), []);
});
