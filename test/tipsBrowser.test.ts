// The kit's tooltip in headless Chromium: a part of the bar with tooltips of its own (tipsRef) shows them in the full bar
// and, once, in a fitted one, where the bar's other keys have the bar's; and a tooltip that is up says what its key says
// now.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };

before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("tips", { width: 900, height: 300 });
  url = await page.bundle("test/tips.page.tsx", { body: "margin:0" });
});
after(() => page?.close());

const tipsUp = () => page.ev<string[]>('[...document.querySelectorAll(".bar-tip")].map((t) => t.textContent)');

async function rest(selector: string) {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 290, pointerType: "mouse" });
  const c = await page.ev<{ x: number; y: number }>(`(() => {
    const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y, pointerType: "mouse" });
  await page.until('!!document.querySelector(".bar-tip")');
}

test("a part's own tooltips, once, in the full bar and in a fitted one; they follow its words", options, async () => {
  for (const [width, fit] of [
    [900, undefined],
    [360, "icons"],
  ] as const) {
    await page.resize(width, 300);
    await page.navigate(url);
    await page.until('!!document.querySelector("#own")');
    await page.ev("document.fonts.ready.then(() => true)");
    await page.settle();
    const steps = await page.ev<string | null>('document.querySelector(".bar").dataset.fit ?? null');
    assert.equal(steps?.split(" ")[0] ?? undefined, fit, `${width}: the bar's fit (${steps})`);
    await rest("#own");
    // the bar's own tooltip would come at the same moment
    await page.settle();
    assert.deepEqual(await tipsUp(), ["Latest on release: 0.12.1\nYou have the latest version"], `${width}: one`);
    await page.ev('window.say("Checking for updates")');
    await page.until('document.querySelector(".bar-tip").textContent === "Checking for updates"');
    assert.deepEqual(await tipsUp(), ["Checking for updates"], `${width}: as the button says it now`);
  }
  await rest("#bars");
  assert.deepEqual(await tipsUp(), [
    "A key whose long label leaves a narrow window no room for the full bar: Commands",
  ]);
});
