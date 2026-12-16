import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { channels, hexOf, hsvOf, wheelAt } from "../src/controls/colorModel.ts";
import { type Chromium, NO_CHROMIUM, SHIFT, sleep, openChromium } from "./browser.ts";

// The colour wheel in Chromium (demo/color.tsx, the kit's example page: three panels and a key that opens one in a popover):
// the colour a press on the wheel reports is the colour of the pixel under it, and the handle goes back there when that
// colour comes in again; the slider, a typed and a pasted code, a wrong code, the arrow keys and Escape. Skipped where no
// Chromium is installed.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("color-wheel", { width: 1100, height: 900 });
  url = await page.bundle("demo/color.tsx", { body: "margin:0" });
});
after(async () => {
  await page?.close();
});

const START = "#d92d20"; // the first panel's colour in the page
const open = async (query = "") => {
  await page.navigate(url + query);
  await page.until('!!document.querySelector(".pb-color-disc")');
  await sleep(200);
};

type Disc = { x: number; y: number; r: number };
/** The first panel's wheel: its middle and radius, in the viewport. */
const disc = () =>
  page.ev<Disc>(
    `(() => { const b = document.querySelector(".pb-color-disc").getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, r: b.width / 2 }; })()`,
  );
/** Where a place on the wheel is, from -1 to 1 across it with y up. */
const place = (d: Disc, x: number, y: number): [number, number] => [d.x + x * d.r, d.y - y * d.r];
const mouse = (type: string, [x, y]: [number, number], buttons = 0) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    ...(type === "mouseMoved" ? { buttons } : { button: "left", clickCount: 1 }),
  });
const tap = async (at: [number, number]) => {
  await mouse("mouseMoved", at);
  await mouse("mousePressed", at);
  await mouse("mouseReleased", at);
};
/** What the first panel last reported (newest first): `#rrggbb` and `done` when the change was over. */
const log = async () =>
  (await page.ev<string>(`document.querySelectorAll(".demo-log")[0].textContent`)).split(/\s{2,}/);
const field = () => page.ev<string>(`document.querySelectorAll(".pb-color-code input")[0].value`);
const focusField = () =>
  page.ev(`(() => { const i = document.querySelectorAll(".pb-color-code input")[0]; i.focus(); i.select(); })()`);
const dot = () =>
  page.ev<[number, number]>(
    `(() => { const b = document.querySelector(".pb-color-dot").getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`,
  );
const valueNow = () => page.ev<number>(`+document.querySelector(".pb-color-disc").getAttribute("aria-valuenow")`);
const valueText = () => page.ev<string>(`document.querySelector(".pb-color-disc").getAttribute("aria-valuetext")`);
const bad = () => page.ev<boolean>(`!!document.querySelector(".pb-color-bad")`);
/** The colours of the viewport's pixels at these places, from a screenshot. */
const pixels = async (at: [number, number][]) =>
  page.ev<number[][]>(`(async () => {
    const img = new Image();
    img.src = "data:image/png;base64,${await page.shot()}";
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const x = c.getContext("2d");
    x.drawImage(img, 0, 0);
    return ${JSON.stringify(at)}.map(([px, py]) => [...x.getImageData(Math.round(px), Math.round(py), 1, 1).data].slice(0, 3));
  })()`);
const near = (a: number[], hex: string, by = 4) =>
  channels(hex).every((c, i) => Math.abs(a[i] - c * 255) <= by) ||
  assert.fail(`${a} is not ${hex} (${channels(hex).map((c) => Math.round(c * 255))})`);
const SHOT = async (name: string) => {
  if (process.env.SHOT_UI) page.save("SHOT_UI", name, await page.shot());
};

test(
  "a press on the wheel gives the colour of the pixel under it, and the colour brings the handle back",
  options,
  async () => {
    await open();
    const d = await disc();
    const v = hsvOf(START).v;
    // the hue is the angle from the top, the strength the distance from the middle, the brightness stays as it was
    const press = place(d, 0.5, 0);
    await tap(press);
    const [first] = await log();
    const want = hexOf({ ...wheelAt(0.5, 0, 0), v });
    assert.equal(first, `${want} done`, "a quarter turn from the top, half way out");
    assert.equal(await field(), want, "the code follows");
    assert.equal(await valueNow(), 90);
    assert.equal(await valueText(), "Hue 90°, strength 50%");
    // press elsewhere, so nothing covers the first place, and read the pixel there
    const other = place(d, -0.4, -0.3);
    await tap(other);
    const [o] = await log();
    assert.equal(o, `${hexOf({ ...wheelAt(-0.4, -0.3, 90), v })} done`);
    const [under, under2] = await pixels([press, other]);
    near(under, want);
    near(under2, o.slice(0, 7));
    await SHOT("wheel-pressed");
    // the colour that came from the press goes back to the place of the press, to the pixel, not to where 8-bit rounding says
    await focusField();
    await page.send("Input.insertText", { text: want });
    await sleep(100);
    const [x, y] = await dot();
    assert.ok(Math.hypot(x - press[0], y - press[1]) <= 3, `the handle is back at the press: ${x},${y} for ${press}`);
  },
);

test("a drag reports as it goes and says it is done once, at the release", options, async () => {
  await open();
  const d = await disc();
  const from = place(d, 0.3, 0.3);
  await mouse("mouseMoved", from);
  await mouse("mousePressed", from);
  let l = await log();
  assert.ok(!l[0].endsWith("done"), `held: ${l[0]}`);
  await mouse("mouseMoved", place(d, 0.5, 0.2), 1);
  await mouse("mouseMoved", place(d, 0.7, 0), 1);
  l = await log();
  assert.ok(l.length >= 2 && !l.some((e) => e.endsWith("done")), `on the way: ${l}`);
  assert.equal(l[0], hexOf({ ...wheelAt(0.7, 0, 0), v: hsvOf(START).v }));
  await mouse("mouseReleased", place(d, 0.7, 0));
  l = await log();
  assert.equal(l[0], `${hexOf({ ...wheelAt(0.7, 0, 0), v: hsvOf(START).v })} done`);
  assert.equal(l.filter((e) => e.endsWith("done")).length, 1);
});

test("the slider sets the brightness and the wheel dims with it", options, async () => {
  await open();
  const before = hsvOf(START);
  const r = await page.ev<{ x: number; y: number; w: number }>(
    `(() => { const b = document.querySelector(".pb-color-bright").getBoundingClientRect(); return { x: b.x, y: b.y + b.height / 2, w: b.width }; })()`,
  );
  // a press half way along the track, held: live, then done at the release
  await mouse("mouseMoved", [r.x + r.w / 2, r.y]);
  await mouse("mousePressed", [r.x + r.w / 2, r.y]);
  let l = await log();
  assert.ok(!l[0].endsWith("done"), `held: ${l[0]}`);
  await mouse("mouseReleased", [r.x + r.w / 2, r.y]);
  l = await log();
  assert.ok(l[0].endsWith("done"));
  const now = hsvOf(l[0].slice(0, 7));
  assert.ok(Math.abs(now.v - 0.5) < 0.1, `about half: ${now.v}`);
  assert.ok(Math.abs(now.h - before.h) < 2, "the hue stays");
  // the keys: one step each, each a change done
  await page.ev(`document.querySelector(".pb-color-bright").focus()`);
  const pct = () => page.ev<string>(`document.querySelector(".pb-color-bright").getAttribute("aria-valuetext")`);
  const was = parseInt(await pct(), 10);
  await page.key("ArrowRight");
  assert.equal(await pct(), `${was + 1}%`);
  assert.ok((await log())[0].endsWith("done"), "a key is one change, done");
  // the dimmed wheel: the pixel at the middle of the right side is the colour that press would give
  const d = await disc();
  const at = place(d, 0.6, 0);
  const [px] = await pixels([at]);
  near(px, hexOf({ ...wheelAt(0.6, 0, now.h), v: (was + 1) / 100 }));
  // black is a wheel with nothing to press on: the first press lifts the brightness to full
  await page.ev(`(() => { const i = document.querySelector(".pb-color-bright"); i.focus(); })()`);
  await page.key("Home");
  assert.equal(await pct(), "0%");
  await tap(place(d, 0.5, 0));
  assert.equal(await pct(), "100%");
});

test(
  "a typed code is taken at the sixth digit, a pasted one at once, in any case, with or without the #",
  options,
  async () => {
    await open();
    await focusField();
    await page.send("Input.insertText", { text: "#" }); // the harness's key() has no key for a #
    for (const c of "33669") await page.key(c);
    assert.deepEqual(await log(), ["nothing yet"], "five digits are the start of a code, not a colour");
    assert.equal(await bad(), false, "and not wrong yet");
    await page.key("9");
    assert.equal((await log())[0], "#336699 done");
    assert.equal(await field(), "#336699");
    // the handle and the wheel follow
    assert.equal(await valueNow(), Math.round(hsvOf("#336699").h));
    // pasted: capitals, spaces, no #
    await focusField();
    await page.send("Input.insertText", { text: "  8FD14F " });
    await sleep(100);
    assert.equal((await log())[0], "#8fd14f done");
    assert.equal(await bad(), false);
    // the key it leaves: the code shows the colour as the part has it
    await page.ev(`document.querySelectorAll(".pb-color-code input")[0].blur()`);
    await sleep(50);
    assert.equal(await field(), "#8fd14f");
  },
);

test("a wrong code changes nothing and is said; the right one takes the words away", options, async () => {
  await open();
  const before = await valueText();
  await focusField();
  await page.send("Input.insertText", { text: "#12345g" });
  await sleep(100);
  assert.equal(await bad(), true, "a character that is no digit can never become a code");
  assert.deepEqual(await log(), ["nothing yet"], "nothing reported");
  assert.equal(await valueText(), before, "the wheel stays");
  assert.equal(await page.ev(`document.querySelector(".pb-color-code input").getAttribute("aria-invalid")`), "true");
  const words = await page.ev<string>(`document.querySelector(".pb-color-bad").textContent`);
  assert.match(words, /Not a colour code/);
  assert.equal(await page.ev(`document.querySelector(".pb-color-bad").getAttribute("role")`), "alert");
  assert.equal(
    await page.ev(
      `document.querySelector(".pb-color-code input").getAttribute("aria-describedby") === document.querySelector(".pb-color-bad").id`,
    ),
    true,
    "the field points at the words",
  );
  await SHOT("wheel-wrong-code");
  // a code too short to be one, left with Enter, is wrong too; the colour stays
  await focusField();
  await page.send("Input.insertText", { text: "12" });
  await page.key("Enter");
  assert.equal(await bad(), true);
  assert.deepEqual(await log(), ["nothing yet"]);
  // three digits: the short form, taken once Enter says it is whole
  await focusField();
  await page.send("Input.insertText", { text: "#0af" });
  assert.equal(await bad(), false, "three digits are the start of six, not wrong");
  await page.key("Enter");
  assert.equal((await log())[0], "#00aaff done");
  assert.equal(await field(), "#00aaff");
  // empty and left: back to the colour, no words
  await focusField();
  await page.send("Input.insertText", { text: "" });
  await page.key("Backspace");
  await page.ev(`document.querySelectorAll(".pb-color-code input")[0].blur()`);
  await sleep(50);
  assert.equal(await field(), "#00aaff");
  assert.equal(await bad(), false);
});

test(
  "the arrow keys turn the hue and set the strength; a held key reports as it goes, done at the key up",
  options,
  async () => {
    await open();
    const start = hsvOf(START);
    await page.ev(`document.querySelector(".pb-color-disc").focus()`);
    assert.equal(await valueNow(), Math.round(start.h));
    await page.keyDown("ArrowRight");
    let l = await log();
    assert.ok(!l[0].endsWith("done"), `held: ${l[0]}`);
    await page.keyUp("ArrowRight");
    l = await log();
    assert.ok(l[0].endsWith("done"), `let go: ${l[0]}`);
    assert.equal(await valueNow(), Math.round(start.h + 4), "right turns the hue on by a step");
    await page.key("ArrowLeft");
    assert.equal(await valueNow(), Math.round(start.h), "left turns it back");
    await page.key("ArrowRight", SHIFT);
    assert.equal(await valueNow(), Math.round(start.h + 20), "Shift takes five steps");
    const strength = async () => parseInt((await valueText()).replace(/.*strength (\d+)%.*/, "$1"), 10);
    const s0 = await strength();
    await page.key("ArrowUp");
    assert.equal(await strength(), s0 + 4, "up sets the strength up by a step");
    await page.key("ArrowDown");
    await page.key("ArrowDown");
    assert.equal(await strength(), s0 - 4);
    // a key that is none of them is left to the page
    const prevented = await page.ev<boolean>(
      `(() => { const e = new KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true }); document.querySelector(".pb-color-disc").dispatchEvent(e); return e.defaultPrevented; })()`,
    );
    assert.equal(prevented, false);
  },
);

test("a ready colour is one press; the panel names its parts for a screen reader", options, async () => {
  await open();
  const names = await page.ev<string[]>(
    `[...document.querySelectorAll('.pb-color')[0].querySelectorAll('.pb-color-swatch')].map((b) => b.getAttribute('aria-label'))`,
  );
  assert.deepEqual(names, ["Accent", "Red", "Gold", "Teal", "Black", "White"]);
  assert.equal(
    await page.ev(`document.querySelectorAll('.pb-color')[2].querySelectorAll('.pb-color-swatch').length`),
    0,
    "no ready colours unless the caller gives them",
  );
  await page.ev(`document.querySelectorAll('.pb-color')[0].querySelector('[aria-label=Gold]').click()`);
  const gold = (await log())[0];
  assert.match(gold, /^#[0-9a-f]{6} done$/);
  assert.equal(await field(), gold.slice(0, 7));
  assert.equal(
    await page.ev(
      `document.querySelectorAll('.pb-color')[0].querySelector('[aria-label=Gold]').getAttribute('aria-pressed')`,
    ),
    "true",
  );
  assert.equal(
    await page.ev(
      `document.querySelectorAll('.pb-color')[0].querySelector('[aria-label=Red]').getAttribute('aria-pressed')`,
    ),
    "false",
  );
  const roles = await page.ev<string[]>(
    `[...document.querySelectorAll('.pb-color')[0].querySelectorAll('[role=slider], input')].map((e) => e.getAttribute('aria-label'))`,
  );
  assert.deepEqual(roles, ["Hue and strength", "Brightness", "Colour code"]);
  assert.equal(
    await page.ev(`document.querySelector('.pb-color-disc').getAttribute('aria-roledescription')`),
    "colour wheel",
  );
});

test(
  "the key opens the panel; Escape closes it and nothing else, and the focus goes back to the key",
  options,
  async () => {
    await open();
    const key = `document.querySelector(".pb-color-key")`;
    assert.equal(await page.ev(`${key}.getAttribute("aria-label")`), "Colour #4e62d9", "named with its colour");
    assert.equal(await page.ev(`${key}.getAttribute("aria-expanded")`), "false");
    await page.ev(`${key}.click()`);
    assert.ok(await page.until(`!!document.querySelector(".pb-color-pop[role=dialog]")`));
    assert.equal(await page.ev(`${key}.getAttribute("aria-expanded")`), "true");
    assert.equal(await page.ev(`document.body.textContent.includes("open")`), true, "the page is told");
    assert.equal(
      await page.ev(`document.activeElement.className.includes("pb-color-disc")`),
      true,
      "the wheel has the focus",
    );
    await SHOT("wheel-key-open");
    await page.key("Escape");
    assert.ok(await page.until(`!document.querySelector(".pb-color-pop[role=dialog] .pb-color")`), "closed");
    assert.equal(await page.ev(`document.activeElement === ${key}`), true, "the key has the focus again");
    assert.equal(await page.ev(`${key}.getAttribute("aria-expanded")`), "false");
    // Escape with no panel open goes where it would have gone: nobody takes it
    const taken = await page.ev<boolean>(
      `(() => { const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(e); return e.defaultPrevented; })()`,
    );
    assert.equal(taken, false, "the key leaves Escape alone when it is closed");
    // Tab past the last field closes it too, and goes on from the key; a press outside closes it
    await page.ev(`${key}.click()`);
    assert.ok(await page.until(`!!document.querySelector(".pb-color-pop[role=dialog]")`));
    await page.ev(`document.querySelector(".pop-float .pb-color-swatch:last-of-type").focus()`);
    await page.key("Tab");
    assert.ok(await page.until(`!document.querySelector(".pb-color-pop[role=dialog] .pb-color")`), "Tab out closes it");
    assert.equal(await page.ev(`document.activeElement === ${key}`), true);
    await page.ev(`${key}.click()`);
    assert.ok(await page.until(`!!document.querySelector(".pb-color-pop[role=dialog]")`));
    await tap([5, 880]);
    assert.ok(
      await page.until(`!document.querySelector(".pb-color-pop[role=dialog] .pb-color")`),
      "a press outside closes it",
    );
  },
);

test("the wheel in the dark theme: the same colour under the press", options, async () => {
  await open("?theme=dark");
  const d = await disc();
  const at = place(d, 0, 0.6);
  await tap(place(d, -0.5, -0.5));
  const [px] = await pixels([at]);
  near(px, hexOf({ ...wheelAt(0, 0.6, 0), v: hsvOf(START).v }));
  await SHOT("wheel-dark");
});
