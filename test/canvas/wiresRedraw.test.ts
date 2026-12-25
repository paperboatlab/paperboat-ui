import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

// A canvas of 300 wires draws itself again while a run goes (a part's value changes): the wires, which did not change,
// are not drawn again with it, locked or not. Skipped where no Chromium is installed (CHROME names one).

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("canvas-wires-redraw", { width: 1200, height: 800 });
  url = await page.bundle("test/canvas/wiresRedraw.page.tsx");
});
after(() => page?.close());

for (const [query, name] of [
  ["", "a locked canvas"],
  ["?open", "a canvas that takes changes"],
])
  test(`${name} draws no wire again when a part's value changes`, options, async () => {
    await page.navigate(`${url}${query}`);
    await page.until(`document.querySelectorAll(".react-flow__edge").length === 300`, 200);
    await page.settle();
    await sleep(600); // ports measured, the view fitted, wires routed round the parts
    const before = await page.ev<number>("window.redraws()");
    let ms = 0;
    for (let i = 0; i < 20; i++) ms += await page.ev<number>("window.step()");
    const drawn = (await page.ev<number>("window.redraws()")) - before;
    console.log(`# ${name}: ${drawn} wires drawn again in 20 steps, ${(ms / 20).toFixed(1)} ms a step`);
    assert.equal(drawn, 0);
  });
