// A plot's row of signal keys (src/plot/bar/PlotHead.tsx) at every width, in Chromium (plotRow.page.tsx). Its count of
// keys once fed itself: "6 more" is wider than "7 more" in proportional figures, so showing one key made the next
// measurement show another, until React gave up and the page was blank. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "../browser.ts";

let c: Chromium;
before(async () => {
  if (NO_CHROMIUM) return;
  c = await openChromium("plot-row", { width: 1800, height: 700 });
  await c.navigate(await c.bundle("test/plot/plotRow.page.tsx", { body: "margin:0" }));
  assert.ok(await c.until("typeof window.sweep === 'function'"), "the page");
  await c.ev("window.ready()");
});
after(async () => c?.close());

const options = { skip: NO_CHROMIUM, timeout: 240_000 };
const counts = JSON.stringify(Array.from({ length: 25 }, (_, i) => i + 2));

test("2 to 26 signals from 300 to 1700 px: the row holds, and a key and N more can be pressed", options, async () => {
  assert.deepEqual(await c.ev<string[]>(`window.sweep(${counts}, 300, 1700, 5)`), []);
});

test("numbers that grow longer during a run don't send the row round", options, async () => {
  assert.deepEqual(await c.ev<string[]>(`window.grow(${JSON.stringify([2, 5, 8, 12, 14, 26])}, 300, 1700, 10)`), []);
});

// Whatever the font does: with nothing keeping "N more" one width, the count still can't feed itself.
test("with nothing keeping N more one width, the row still never goes round", options, async () => {
  await c.ev(`(() => {
    const style = document.createElement("style");
    style.textContent = ".pb-plot-rest .pb-plot-count { min-width: 0 !important } .pb-plot-rest { font-variant-numeric: proportional-nums !important } .pb-plot-count { font-variant-numeric: proportional-nums !important }";
    document.head.append(style);
    return true;
  })()`);
  const faults = await c.ev<string[]>(`window.grow(${JSON.stringify([8, 12, 14])}, 300, 1700, 10)`);
  assert.deepEqual(faults, []);
});
