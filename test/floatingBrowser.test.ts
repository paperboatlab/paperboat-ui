// A floating window of an app's own (floating.page.tsx): it first opens as high as what is in it, where the app says, and
// is moved by its head and sized by its corner, by pointer and keys, kept where it was left, Esc from inside it only, its
// keys in sight while the middle scrolls, and the whole window of a narrow app under the bar. In a browser; skipped where
// no Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("floating", { width: 1000, height: 700 });
  url = await page.bundle("test/floating.page.tsx", {
    body: "margin:0;font:var(--size-sm)/1.45 var(--font-sans);color:var(--text)",
  });
});
after(() => page?.close());

const open = async (width = 1000, height = 700, query = "") => {
  await page.resize(width, height, 1);
  await page.navigate(`${url}${query}`);
  assert.ok(await page.until('!!document.getElementById("open")'));
  await page.ev(
    `localStorage.clear(); document.getElementById("open").focus(); document.getElementById("open").click()`,
  );
  assert.ok(await page.until('!!document.querySelector(".pb-float")'));
  await page.settle();
};
const box = () =>
  page.ev<{ x: number; y: number; w: number; h: number }>(
    `(() => { const r = document.querySelector(".pb-float").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
  );
const centre = (selector: string) =>
  page.ev<{ x: number; y: number }>(
    `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
  );
const drag = async (from: { x: number; y: number }, dx: number, dy: number) => {
  const at = { button: "left", clickCount: 1 };
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", ...from, ...at });
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: from.x + dx,
    y: from.y + dy,
    ...at,
    buttons: 1,
  });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: from.x + dx, y: from.y + dy, ...at });
  await sleep(100);
};
const did = () => page.ev<string[]>("window.did.splice(0)");

test(
  "it opens at the app's right under its bar, up to the room there is, the focus in it, its keys in sight and the middle scrolling",
  options,
  async () => {
    await open();
    assert.deepEqual(await box(), { x: 566, y: 56, w: 420, h: 630 });
    assert.equal(await page.ev(`document.querySelector(".pb-float").contains(document.activeElement)`), true);
    assert.deepEqual(
      await page.ev(`(() => { const d = document.querySelector(".pb-float"), b = d.querySelector(".pb-float-body");
      const hit = (e) => { const r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); };
      return [d.scrollHeight - d.clientHeight, b.scrollHeight > b.clientHeight + 100, hit(d.querySelector(".dialog-actions .key:last-child")), hit(d.querySelector(".dialog-head .remove")), getComputedStyle(d).borderRadius !== "0px"]; })()`),
      [0, true, true, true, true],
    );
  },
);

test("what an app writes in its foot stands level with the keys and starts under the title", options, async () => {
  await open();
  const [words, key, title] = await page.ev<{ x: number; mid: number }[]>(
    `[["#said", 1], [".dialog-actions .key", 0], [".pb-float-head h2", 1]].map(([at, words]) => {
      const e = document.querySelector(at), range = document.createRange();
      range.selectNodeContents(e);
      const r = (words ? range : e).getBoundingClientRect();
      return { x: r.x, mid: r.y + r.height / 2 };
    })`,
  );
  assert.ok(Math.abs(words.mid - key.mid) <= 1, `the words' middle ${words.mid}, the key's ${key.mid}`);
  assert.equal(words.x, title.x);
});

test(
  "the head moves it and the corner sizes it, by the pointer and the arrows, and it stays where it was left",
  options,
  async () => {
    await open(1000, 700, "?rows=4"); // low enough to be moved down
    const was = await box();
    await drag(await centre(".pb-float-head h2"), -200, 100);
    assert.deepEqual(await box(), { ...was, x: was.x - 200, y: was.y + 100 });
    await page.ev(`document.querySelector(".pb-float-head").focus()`);
    await page.key("ArrowLeft");
    await sleep(50);
    assert.equal((await box()).x, was.x - 224);
    await drag(await centre(".pb-float-edge.se"), 60, 40);
    let now = await box();
    assert.deepEqual([now.w, now.h], [was.w + 60, was.h + 40]);
    await page.ev(`document.querySelector(".pb-float-edge.se").focus()`);
    await page.key("ArrowUp");
    await sleep(50);
    now = await box();
    assert.equal(now.h, was.h + 16);
    // no smaller than its least
    await drag(await centre(".pb-float-edge.se"), -900, -900);
    now = await box();
    assert.deepEqual([now.w, now.h], [300, 220]);

    // closed and opened again, it is where it was left
    await page.ev(`document.querySelector(".pb-float .dialog-head .remove").click()`);
    await sleep(100);
    await page.ev(`document.getElementById("open").click()`);
    await sleep(150);
    assert.deepEqual(await box(), now);
  },
);

/** Nothing in the window scrolls, so it is as high as what is in it. */
const fits = () =>
  page.ev<boolean>(
    `(() => { const b = document.querySelector(".pb-float-body"); return b.scrollHeight <= b.clientHeight + 1; })()`,
  );

test("with little in it, it is as high as that, and grows with it until a person sizes it", options, async () => {
  await open(1000, 700, "?rows=2");
  const low = await box();
  assert.deepEqual([low.x, low.y, low.w], [566, 56, 420]);
  assert.ok(low.h < 300 && (await fits()), `${low.h}`);
  await page.ev(`document.getElementById("more").click()`);
  await page.settle();
  const more = await box();
  assert.ok(more.h > low.h + 40 && more.y === low.y && (await fits()), `${more.h}`);
});

test("an app says where it first stands: at the foot of that, in its middle; moved, it is kept", options, async () => {
  // the app's box: 40, 120, 600 × 500, so its foot is at 620 and its middle at 340
  await open(1000, 700, "?what=room&rows=2");
  const first = await box();
  assert.deepEqual([first.x, first.w, first.y + first.h], [130, 420, 620]);
  assert.ok(await fits());
  await page.ev(`document.getElementById("more").click()`);
  await page.settle();
  const grown = await box();
  assert.ok(grown.h > first.h + 40 && grown.y + grown.h === 620, "it grows upward, its foot where it was");
  // no higher than the app's box: from there what is in it scrolls
  for (let i = 0; i < 6; i++) await page.ev(`document.getElementById("more").click()`);
  await page.settle();
  const full = await box();
  assert.deepEqual([full.y, full.h], [120, 500]);
  assert.ok(!(await fits()));

  // a move starts from where it stands, and its size stays as it was
  await drag(await centre(".pb-float-head h2"), 100, -30);
  const moved = await box();
  assert.deepEqual(moved, { x: 230, y: 90, w: 420, h: 500 });
  await page.ev(`document.querySelector(".pb-float .dialog-head .remove").click()`);
  await sleep(100);
  await page.ev(`document.getElementById("open").click()`);
  await sleep(150);
  assert.deepEqual(await box(), moved, "opened again where it was left, not where the app says");
  await page.resize(700, 500, 1);
  await page.settle();
  const small = await box();
  assert.ok(small.x >= 14 && small.y >= 56 && small.x + small.w <= 686 && small.y + small.h <= 486, "whole in view");
});

test("sized by the arrow keys before it was ever moved, it starts from what it has on screen", options, async () => {
  await open(1000, 700, "?what=room&rows=2");
  const was = await box();
  await page.ev(`document.querySelector(".pb-float-edge.se").focus()`);
  await page.key("ArrowRight");
  await sleep(50);
  const now = await box();
  // the smallest it gets is 220: a window lower than that takes it as it is sized
  assert.deepEqual([now.x, now.w, now.h], [was.x, was.w + 24, Math.max(220, was.h)]);
});

test(
  "Esc from inside it closes it and gives the focus back; Esc outside it, and its keys, are not the page's",
  options,
  async () => {
    await open();
    await did();
    await page.ev(`document.querySelector('[aria-label="Gain 1"]').focus()`);
    await page.key("Escape");
    await sleep(100);
    assert.deepEqual(await did(), ["closed"], "the page under it hears nothing of that Esc");
    assert.equal(await page.ev(`!!document.querySelector(".pb-float")`), false);
    assert.equal(await page.ev(`document.activeElement.id`), "open");

    await page.ev(`document.getElementById("open").click()`);
    await sleep(150);
    await page.ev(`document.getElementById("open").focus()`);
    await did();
    await page.key("Escape");
    await sleep(100);
    assert.equal(await page.ev(`!!document.querySelector(".pb-float")`), true, "Esc beside it leaves it");
  },
);

test("in a narrow app it covers the whole under the bar and doesn't move", options, async () => {
  await open(500, 640, "?what=room&rows=2");
  const was = await box();
  assert.deepEqual(was, { x: 14, y: 56, w: 472, h: 570 });
  assert.equal(await page.ev(`!!document.querySelector(".pb-float-edge")`), false);
  await drag(await centre(".pb-float-head h2"), -100, 50);
  assert.deepEqual(await box(), was);
});
