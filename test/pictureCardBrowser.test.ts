import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, CTRL, NO_CHROMIUM, openChromium, SHIFT, sleep } from "./browser.ts";

// PictureCard in Chromium (pictureCard.page.tsx): several runs picked by click, Ctrl, Shift and the tick; the keys and
// the tick only under the pointer or with the focus, in the time's place; a pin that stays in view; a run that goes
// (its spinner, how far it is, Stop); words that are never cut; Delete; the drag; the fold; pictures that show whole
// whatever their shape; a card with none of that (Julix's figures); and a touch screen, where all of it shows and nothing lies over anything. CARD_SHOTS=<dir> saves
// screenshots. Skipped where no Chromium is installed.

// a headless Chromium has no mouse, so it says `hover: none`: these switches give it one
const MOUSE = "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4";
let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
const start = async (args: string[]) => {
  page = await openChromium("picture-card", { width: 640, height: 560, args });
  url = await page.bundle("test/pictureCard.page.tsx", { body: "margin:0;font:13px sans-serif" });
};
before(async () => {
  if (!NO_CHROMIUM) await start([MOUSE]);
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const open = async (panel: string, theme = "light") => {
  await page.navigate(`${url}?panel=${panel}&theme=${theme}`);
  await page.until('!!document.querySelector(".pb-picture-card")');
  await ev("document.fonts.ready.then(() => true)");
  await move(600, 540);
};
/** The cards in order: Run 5 (goes), 4, 3 (stopped), 2 (failed), 1 (pinned), then Rig's 2 and 1. */
const at = (n: number, inner = "") => `document.querySelectorAll(".pb-picture-card")[${n}]${inner}`;
const q = (selector: string) => `.querySelector('${selector}')`;
const FACE = q(".pb-picture-card-face"),
  TICK = q("input"),
  TIME = q("time"),
  PIN = q(".pb-picture-card-pin"),
  REMOVE = q(".remove");
const mouse = (type: string, x: number, y: number, more: object = {}) =>
  page.send("Input.dispatchMouseEvent", { type, x, y, button: "none", ...more });
const move = async (x: number, y: number) => {
  await mouse("mouseMoved", x, y);
  await page.settle();
};
const press = async (element: string, modifiers = 0) => {
  const [x, y] = await page.middle(element);
  const more = { button: "left", clickCount: 1, modifiers };
  await mouse("mouseMoved", x, y, { modifiers });
  await mouse("mousePressed", x, y, more);
  await mouse("mouseReleased", x, y, more);
  await sleep(30);
};
const picked = () => ev<string>("window.state.picked.join(' ')");
const said = () => ev<string>("window.said.splice(0).join(', ')");
const opacity = (element: string) => ev<number>(`+getComputedStyle(${element}).opacity`);
const shot = async (name: string) => page.save("CARD_SHOTS", name, await page.shot());

test("click, Ctrl, Shift and the tick pick runs of one model", options, async () => {
  await open("runs");
  await press(at(1, FACE));
  assert.equal(await picked(), "d4");
  await press(at(1, FACE));
  assert.equal(await picked(), "", "a click on the only one puts it away");
  await press(at(1, FACE));
  await press(at(3, FACE), CTRL);
  assert.equal(await picked(), "d4 d2");
  assert.equal(await ev(`${at(3, FACE)}.getAttribute("aria-pressed")`), "true");
  await press(at(4, FACE), SHIFT);
  assert.equal(await picked(), "d2 d1", "a run from the last press");
  await press(at(2, TICK));
  assert.equal(await picked(), "d3 d2 d1", "the tick adds one");
  // away from the cards the ticks of the picked ones stay, the others go
  await move(600, 540);
  assert.equal(await opacity(at(2, q(".pb-picture-card-tick"))), 1);
  assert.equal(await opacity(at(1, q(".pb-picture-card-tick"))), 0);
  await shot("runs-picked");
  await press(at(2, TICK));
  assert.equal(await picked(), "d2 d1", "and takes it away");
  await press(at(5, FACE), CTRL);
  assert.equal(await picked(), "r2", "another model's run is picked alone");
  await move(600, 540);
  assert.equal(await opacity(at(5, q(".pb-picture-card-tick"))), 0, "one alone needs no tick");
});

test("the keys take the time's place under the pointer and with the focus; a pin stays", options, async () => {
  await open("runs");
  await shot("runs");
  assert.equal(await opacity(at(1, TIME)), 1);
  assert.equal(await opacity(at(1, REMOVE)), 0);
  assert.equal(await opacity(at(1, PIN)), 0);
  assert.equal(await opacity(at(4, PIN)), 1, "pinned: in view at rest");
  assert.ok(
    await ev(`${at(4, TIME)}.getBoundingClientRect().right <= ${at(4, PIN)}.getBoundingClientRect().left + 1`),
    "beside its time",
  );
  const [x, y] = await page.middle(at(1, FACE));
  await move(x, y);
  assert.equal(await opacity(at(1, TIME)), 0);
  assert.equal(await opacity(at(1, REMOVE)), 1);
  await press(at(1, PIN));
  assert.equal(await ev("window.state.pinned.join(' ')"), "d1 d4");
  assert.equal(await ev(`${at(1, PIN)}.getAttribute("aria-label")`), "Unpin Run 4");
  await press(at(1, REMOVE));
  assert.equal(await said(), "remove d4");
  assert.equal(await picked(), "", "its keys never show the card");
  // by keys alone: the card, its tick, its pin, its ×
  await open("runs");
  await ev(`${at(1, FACE)}.focus({ focusVisible: true })`);
  await page.key("Tab");
  await page.settle();
  assert.equal(await ev(`document.activeElement === ${at(1, TICK)}`), true);
  assert.equal(await opacity(at(1, REMOVE)), 1);
  await page.key(" ");
  assert.equal(await picked(), "d4");
  await page.key("Tab");
  assert.equal(await ev(`document.activeElement === ${at(1, PIN)}`), true);
  await page.key("Tab");
  await page.key("Enter");
  assert.equal(await said(), "remove d4");
});

test("a run that goes has a spinner and Stop; what became of a run is never cut", options, async () => {
  await open("runs");
  assert.ok(await ev(`!!${at(0, q(".spinner"))} && !${at(0, TIME)} && !${at(0, PIN)}`));
  assert.equal(await ev(`${at(0, q(".pb-picture-card-sub"))}.textContent`), "J = 0.3 · 1.2 of 2 s");
  await press(at(0, q('[aria-label="Stop Run 5"]')));
  assert.equal(await said(), "stop d5");
  const cut = (n: number, small: string) =>
    ev<boolean>(`(() => { const s = ${at(n, q(small))}; return s.scrollWidth > s.clientWidth; })()`);
  assert.equal(await cut(2, "small:not([class])"), true, "its many parameters");
  assert.equal(await cut(2, "small.stopped"), false, "not when it stopped");
  assert.equal(await ev(`${at(2)}.offsetHeight === ${at(1)}.offsetHeight`), true, "on one line");
  const color = (element: string) => ev<string>(`getComputedStyle(${element}).color`);
  assert.notEqual(await color(at(3, q("small.failed"))), await color(at(2, q("small.stopped"))), "only failed is red");
});

test("Delete on the card, the drag, the fold, and a pin that can't be pressed", options, async () => {
  await open("runs");
  await ev(`${at(1, FACE)}.focus()`);
  await page.key("Backspace");
  await page.key("Delete", SHIFT);
  assert.equal(await said(), "");
  await page.key("Delete");
  assert.equal(await said(), "remove d4");
  assert.equal(await ev(`${at(1, FACE)}.draggable`), true);
  const [x, y] = await page.middle(at(1, FACE));
  await mouse("mousePressed", x, y, { button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 6; i++) await mouse("mouseMoved", x - 6 * i, y, { button: "left", buttons: 1 });
  await page.until("window.said.length > 0");
  assert.equal(await said(), "drag d4");
  await mouse("mouseReleased", x - 36, y, { button: "left" });

  await open("runs");
  const head = `document.querySelector(".pb-picture-group")`;
  assert.equal(await opacity(`${head}${REMOVE}`), 0, "a head that folds keeps its × until pointed at");
  await press(`${head}${q("button")}`);
  assert.equal(await ev("document.querySelectorAll('.pb-picture-card').length"), 2);
  assert.equal(await ev(`${head}${q("button")}.getAttribute("aria-expanded")`), "false");
  await press(`${head}${REMOVE}`);
  assert.equal(await said(), "remove Drive");
  assert.equal(await ev(`${at(1)}.querySelectorAll(".pb-picture-card-keys > *").length`), 1, "no pin to press on r1");
});

test("a picture of any shape shows whole, made small to fit", options, async () => {
  await open("shapes");
  await page.until("[...document.images].every((i) => i.complete && i.naturalWidth)");
  await shot("shapes");
  for (const n of [0, 1, 2]) {
    const fit = await ev<{ inside: boolean; filled: boolean; kept: boolean }>(`(() => {
      const art = ${at(n, q(".pb-picture-card-art"))}, img = art.querySelector("img");
      const a = art.getBoundingClientRect(), i = img.getBoundingClientRect();
      return {
        inside: i.left >= a.left && i.top >= a.top && i.right <= a.right && i.bottom <= a.bottom,
        filled: Math.abs(i.width - art.clientWidth) < 0.5 || Math.abs(i.height - art.clientHeight) < 0.5,
        kept: Math.abs(i.width / i.height - img.naturalWidth / img.naturalHeight) < 0.02,
      };
    })()`);
    assert.deepEqual(fit, { inside: true, filled: true, kept: true }, `card ${n}`);
  }
});

test("a figure's card: no time, tick or pin, a second line that wraps, an × on hover", options, async () => {
  await open("figures");
  await shot("figures");
  assert.equal(
    await ev("document.querySelectorAll('.pb-picture-card :is(input, time, .pb-picture-card-pin)').length"),
    0,
  );
  assert.ok(await ev(`${at(1)}.offsetHeight > ${at(0)}.offsetHeight`), "the long name wraps");
  assert.equal(await opacity("document.querySelector('.pb-picture-group .remove')"), 1, "its run's × is always there");
  assert.equal(await opacity(at(0, REMOVE)), 0);
  await press(at(0, FACE));
  assert.equal(await picked(), "1");
  await press(at(1, FACE));
  assert.equal(await picked(), "2");
  await press(at(0, REMOVE));
  assert.equal(await said(), "remove 1");
});

test("on a touch screen all of it shows, and nothing lies over anything", options, async () => {
  await page.close();
  await start([]);
  await open("runs");
  await shot("runs-touch");
  assert.equal(await ev('matchMedia("(hover: none)").matches'), true);
  for (const n of [0, 1, 4]) {
    assert.equal(await opacity(at(n, REMOVE)), 1);
    assert.equal(await opacity(at(n, q(".pb-picture-card-tick"))), 1);
    const last = n === 0 ? q(".spinner") : TIME;
    assert.equal(await opacity(at(n, last)), 1);
    assert.ok(
      await ev(
        `${at(n, last)}.getBoundingClientRect().right <= ${at(n, q(".pb-picture-card-keys"))}.getBoundingClientRect().left + 1`,
      ),
      `card ${n}: the keys stand after its time`,
    );
  }
});
