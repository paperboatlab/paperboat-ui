import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// The slider in Chromium: a press and a drag on its track, the keys, and that a read-only and a disabled one stay where they
// are. Skipped where no Chromium is installed.

let page: Chromium;
const options = { skip: NO_CHROMIUM, timeout: 60_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("slider", { width: 400, height: 400 });
  await page.navigate(await page.bundle("test/slider.page.tsx", { body: "margin:0" }));
  await page.until('!!document.querySelector("#off input")');
});
after(async () => {
  await page?.close();
});

const value = (name: string) => page.ev<number>(`+document.querySelector("#${name} input").value`);
const heard = (name: string) => page.ev<number[]>(`log[${JSON.stringify(name)}]`);
/** A press at one share of the track, and a drag to another. */
const drag = async (name: string, from: number, to: number) => {
  const b = await page.ev<{ x: number; y: number; w: number }>(
    `(() => { const b = document.querySelector("#${name} input").getBoundingClientRect(); return { x: b.x, y: b.y + b.height / 2, w: b.width }; })()`,
  );
  const at = (share: number) => ({ x: b.x + 8 + (b.w - 16) * share, y: b.y }); // the knob's middle, 16 px across
  const mouse = (type: string, share: number, more: object) =>
    page.send("Input.dispatchMouseEvent", { type, ...at(share), ...more });
  await mouse("mousePressed", from, { button: "left", clickCount: 1, buttons: 1 });
  await mouse("mouseMoved", to, { button: "left", buttons: 1 });
  await mouse("mouseReleased", to, { button: "left", clickCount: 1 });
  await sleep(50);
};

test("a drag moves it, and it is heard at each move", options, async () => {
  await drag("free", 0.5, 0.75);
  const moves = await heard("free");
  assert.ok(moves.length >= 2, "at the press and on the way");
  assert.ok(Math.abs(moves[0] - 50) < 2 && Math.abs(moves.at(-1)! - 75) < 2, String(moves));
  assert.equal(await value("free"), moves.at(-1));
});

test("the keys move it: a hundredth of its length, and to its ends", options, async () => {
  await page.ev('document.querySelector("#free input").focus()');
  const was = await value("free");
  await page.key("ArrowRight");
  assert.ok(Math.abs((await value("free")) - was - 1) < 1e-6);
  await page.key("Home");
  assert.equal(await value("free"), 0);
  await page.key("End");
  assert.equal(await value("free"), 100);
});

test("its name, its words and its value in words are read out", options, async () => {
  const [name, ends, says] = await page.ev<string[]>(
    `(() => { const i = document.querySelector("#free input"); return [i.labels[0].textContent, document.getElementById(i.getAttribute("aria-describedby")).innerText, i.getAttribute("aria-valuetext")]; })()`,
  );
  assert.equal(name, "free");
  assert.match(ends, /slower\s+faster/);
  assert.equal(says, "100 of 100");
});

test("read-only it stays where it is, but takes the focus; disabled it takes none", options, async () => {
  for (const name of ["fixed", "off"]) {
    await drag(name, 0.5, 0.75);
    await page.ev(`document.querySelector("#${name} input").focus()`);
    await page.key("ArrowRight");
    assert.equal(await value(name), 20, name);
    assert.deepEqual(await heard(name), [], name);
    const focused = await page.ev<boolean>(`document.activeElement === document.querySelector("#${name} input")`);
    assert.equal(focused, name === "fixed", name);
  }
});
