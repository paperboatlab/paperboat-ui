// A press while the window fades between light and dark, in headless Chromium, which hits nothing under a view
// transition: the fade ends and the press goes to what is under the pointer (themeTransition.ts).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { type Chromium, CTRL, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };

before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("theme-fade", { width: 700, height: 600 });
  url = await page.bundle("test/themeFade.page.tsx", { body: "margin:0" });
});
beforeEach(async () => {
  if (NO_CHROMIUM) return;
  await page.navigate(url);
  await page.until('!!document.querySelector("#code .cm-content")');
});
after(() => page?.close());

type At = [number, number];
const middle = (id: string) => page.middle(`document.getElementById("${id}")`);
const fading = () => page.ev<boolean>(`document.getAnimations().some((a) => a.effect?.pseudoElement)`);
/** The theme changes, with a fade long enough for any press to fall in it. */
async function fade() {
  await page.ev(`document.documentElement.style.setProperty("--theme-fade", "20s"), toggle()`);
  assert.ok(await page.until(`document.getAnimations().some((a) => a.effect?.pseudoElement)`, 100, 20), "it fades");
}
const mouse = (type: string, [x, y]: At, modifiers = 0) =>
  page.send("Input.dispatchMouseEvent", { type, x, y, modifiers, button: "left", clickCount: 1, pointerType: "mouse" });
/** A press and its release, held as long as a person's. */
async function press(at: At, modifiers = 0) {
  await mouse("mousePressed", at, modifiers);
  await sleep(80);
  await mouse("mouseReleased", at, modifiers);
  await sleep(150);
}
const heard = () => page.ev<string[]>("heard.splice(0)");
const focused = () => page.ev<string>("document.activeElement.id");

test("a press during the fade goes to what is under it, once, and ends the fade", options, async () => {
  const at = await middle("a");
  await fade();
  await press(at);
  assert.deepEqual(await heard(), ["down:a", "a"]);
  assert.equal(await focused(), "a");
  assert.equal(await fading(), false, "the fade is gone");
  // a press outside the popover closed it, as at any other time
  assert.equal(await page.ev("!!document.getElementById('popover')"), false);
  await press(at);
  assert.deepEqual(await heard(), ["down:a", "a"], "and the next press is the browser's own");
});

test("a press in a popover during the fade doesn't close it", options, async () => {
  const at = await middle("in");
  await fade();
  await press(at, CTRL);
  assert.deepEqual(await heard(), ["down:in", "in+ctrl"]);
  assert.equal(await page.ev("!!document.getElementById('popover')"), true);
});

test("a press too short to see the fade end still arrives", options, async () => {
  const at = await middle("a");
  await fade();
  await page.click(...at);
  assert.ok(await page.until(`heard.includes("a")`));
  assert.deepEqual(await heard(), ["down:a", "a"]);
});

test("a press in a text during the fade puts the caret there", options, async () => {
  const at = await page.ev<At>(`(() => {
    const line = document.querySelector("#code .cm-line"), range = document.createRange();
    range.setStart(line.firstChild, 7); range.setEnd(line.firstChild, 8);
    const r = range.getBoundingClientRect();
    return [r.x + 1, r.y + r.height / 2];
  })()`);
  await fade();
  await press(at);
  assert.equal(await page.ev("caret()"), 7);
  assert.equal(await page.ev("!!document.activeElement.closest('#code')"), true);
});

test("a drag that starts in the fade only ends it", options, async () => {
  const [x, y] = await middle("a");
  await fade();
  await mouse("mousePressed", [x, y]);
  await sleep(80);
  await mouse("mouseMoved", [x + 40, y]);
  await mouse("mouseReleased", [x + 40, y]);
  await sleep(150);
  assert.deepEqual(await heard(), []);
  assert.equal(await fading(), false);
});

test("without a press the fade plays on", options, async () => {
  await fade();
  await sleep(600);
  assert.equal(await fading(), true);
});
