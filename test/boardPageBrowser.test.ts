import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// The kit's Board on a page of a fixed shape (Board's `page`; demo/boardPage.tsx): 12 by 8 cells on 1280 by 720, four
// cards of 6 by 4 that fill it.
// - it is zoomed as a whole to fit its box, at any size, and never scrolls;
// - the corner and a drag land in the cell under the pointer at 60 % and at 150 %, and the corner is its own size there;
// - nothing goes below the last row, and a change that would leave a card without room is not taken;
// - `bare`: no bar, size keys or cells until a card is dragged or resized, the corner only under the pointer.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("board-page", { width: 1960, height: 1120 });
  url = await page.bundle("demo/boardPage.tsx", { body: "margin:0", root: "height:100vh" });
});
after(() => page?.close());

const ev = <T>(e: string) => page.ev<T>(e);
type Entry = { block: string; at: [number, number]; span: [number, number] };
const layout = () => ev<Entry[]>("window.tried.layout.instruments");
const of = async (id: string) => (await layout()).find((i) => i.block === id)!;
const rect = (selector: string) =>
  ev<{ x: number; y: number; w: number; h: number }>(
    `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
  );
const mouse = (type: string, x: number, y: number, buttons = 0) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    buttons,
    button: type === "mouseMoved" && !buttons ? "none" : "left",
    clickCount: 1,
    pointerType: "mouse",
  });

async function open(at: number, more = "") {
  await page.navigate(`${url}?at=${at}${more}`);
  await page.until(`!!document.querySelector(".board-cell .cm-content")`);
  await ev("document.fonts.ready.then(() => true)");
  await page.settle();
}
async function arranging() {
  await ev(`document.querySelector(".try-keys button").click()`);
  await page.until(`!!document.querySelector(".board-slot")`);
  await page.settle();
}
/** The middle of cell (col, row), as it is shown. */
const cell = (col: number, row: number) =>
  ev<[number, number]>(
    `(() => { const r = document.querySelectorAll(".board-slot")[${row * 12 + col}].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
  );
async function dragCorner(id: string, to: [number, number]) {
  const grip = await rect(`.board-cell[data-card="${id}"] .board-cell-grip`);
  await mouse("mouseMoved", grip.x + grip.w / 2, grip.y + grip.h / 2);
  await mouse("mousePressed", grip.x + grip.w / 2, grip.y + grip.h / 2, 1);
  await mouse("mouseMoved", to[0], to[1], 1);
  await mouse("mouseReleased", to[0], to[1]);
  await page.settle();
}
/** A card dragged over a point of the grid and dropped there: the browser's drag and drop as the page sees it. */
async function dragCard(id: string, to: [number, number]) {
  await ev(`(async () => {
    const src = document.querySelector('.board-cell[data-card="${id}"]'), grid = document.querySelector(".board-grid");
    const dt = new DataTransfer(), at = { clientX: ${to[0]}, clientY: ${to[1]} }, s = src.getBoundingClientRect();
    const fire = (t, type, p = {}) => t.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, ...p }));
    const frame = () => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
    fire(src, "dragstart", { clientX: s.x + 5, clientY: s.y + 5 }); await frame();
    fire(grid, "dragover", at); await frame();
    fire(grid, "drop", at); fire(src, "dragend"); await frame();
  })()`);
  await page.settle();
}

test("the page is zoomed as a whole to fit its box and never scrolls", options, async () => {
  for (const at of [0.6, 1, 1.5]) {
    await open(at);
    const sheet = await rect(".board-page");
    assert.deepEqual([Math.round(sheet.w), Math.round(sheet.h)], [1280 * at, 720 * at], `at ${at}`);
    // what stands on it can ask the browser how large it is shown
    const zoom = await ev<number>(`document.querySelector(".board-cell .try-card").currentCSSZoom`);
    assert.ok(Math.abs(zoom - at) < 0.001, `zoom ${zoom} at ${at}`);
    assert.ok(
      await ev(`(() => { const g = document.querySelector(".board-grid");
        return g.scrollHeight <= g.clientHeight + 1 && g.scrollWidth <= g.clientWidth + 1; })()`),
      `no scrolling at ${at}`,
    );
  }
  // a box of another shape: the page keeps its own, in the middle
  await page.navigate(url);
  await page.resize(1000, 900);
  await page.until(`Math.round(document.querySelector(".board-page")?.getBoundingClientRect().width) === 1000`);
  const [sheet, fit] = [await rect(".board-page"), await rect(".board-fit")];
  assert.deepEqual([Math.round(sheet.w), Math.round(sheet.h)], [1000, 563]);
  assert.ok(Math.abs(sheet.y - fit.y - (fit.h - sheet.h) / 2) <= 1, "in the middle");
  await page.resize(1960, 1120);
});

test("the corner and a dragged card take the cell under the pointer, at 60 % and at 150 %", options, async () => {
  for (const at of [0.6, 1.5]) {
    await open(at);
    await arranging();
    const { w } = await rect(`.board-cell[data-card="plot"] .board-cell-grip`);
    assert.ok(Math.abs(w - 10) < 0.5, `the corner is its own size at ${at}, not ${w}`);
    await dragCorner("plot", await cell(3, 2));
    assert.deepEqual((await of("plot")).span, [4, 3], `the corner at ${at}`);
    await dragCard("plot", await cell(8, 4));
    assert.deepEqual((await of("plot")).at, [8, 4], `the drag at ${at}`);
  }
});

test(
  "bare: nothing over the cards but the corner under the pointer; the cells show while one moves",
  options,
  async () => {
    await open(1, "&bare");
    await ev(`document.querySelector(".try-keys button").click()`);
    await page.until(`!!document.querySelector(".board-grid.arranging.bare")`);
    await page.settle();
    const count = (s: string) => ev<number>(`document.querySelectorAll(${JSON.stringify(s)}).length`);
    assert.equal(await count(".board-arrange, .board-cell-tools, .board-slot"), 0);
    const shownCorner = (id: string) =>
      ev<string>(`getComputedStyle(document.querySelector('.board-cell[data-card="${id}"] .board-cell-grip')).opacity`);
    await mouse("mouseMoved", 1, 1);
    assert.equal(await shownCorner("plot"), "0");

    // the corner: under the pointer it shows, and the cells while it is dragged
    const grip = await rect(`.board-cell[data-card="plot"] .board-cell-grip`),
      from = [grip.x + grip.w / 2, grip.y + grip.h / 2] as const;
    await mouse("mouseMoved", ...from);
    await page.until(
      `getComputedStyle(document.querySelector('.board-cell[data-card="plot"] .board-cell-grip')).opacity === "1"`,
    );
    await mouse("mousePressed", ...from, 1);
    await page.until(`document.querySelectorAll(".board-slot").length === 96`);
    const to = await cell(3, 2);
    await mouse("mouseMoved", ...to, 1);
    await mouse("mouseReleased", ...to);
    await page.settle();
    assert.deepEqual((await of("plot")).span, [4, 3]);
    assert.equal(await count(".board-slot"), 0);

    // the arrow keys move it, as in Arrange
    await ev(`document.querySelector('.board-cell[data-card="plot"]').focus()`);
    await page.key("ArrowRight");
    await page.settle();
    assert.deepEqual((await of("plot")).at, [1, 0]);

    // a card dragged: the cells show from its start to its drop
    await ev(`(async () => {
    const src = document.querySelector('.board-cell[data-card="plot"]'), grid = document.querySelector(".board-grid");
    const dt = new DataTransfer(), s = src.getBoundingClientRect();
    const fire = (t, type, p = {}) => t.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, ...p }));
    const frame = () => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
    fire(src, "dragstart", { clientX: s.x + 5, clientY: s.y + 5 }); await frame();
    const c = document.querySelectorAll(".board-slot")[0].getBoundingClientRect();
    const at = { clientX: c.x + c.width / 2, clientY: c.y + c.height / 2 };
    fire(grid, "dragover", at); await frame();
    fire(grid, "drop", at); fire(src, "dragend"); await frame();
  })()`);
    await page.settle();
    assert.deepEqual((await of("plot")).at, [0, 0]);
    assert.equal(await count(".board-slot"), 0);
  },
);

test(
  "nothing goes below the last row, and a change that would leave a card without room is not taken",
  options,
  async () => {
    await open(1);
    await arranging();
    await ev(`document.querySelector('.board-cell[data-card="flow"]').focus()`);
    for (let i = 0; i < 3; i++) await page.key("ArrowDown");
    await page.settle();
    assert.deepEqual((await of("flow")).at, [0, 4]);
    // four cards of 6 by 4 fill the page: a card as large as the page would leave the others nowhere to be
    const before = await layout();
    await dragCorner("plot", await cell(11, 7));
    assert.deepEqual(await layout(), before);
    assert.equal(await ev(`document.querySelectorAll(".board-cell").length`), 4);
    // and one carried past the bottom stops on the last rows
    await dragCard("plot", await cell(0, 7));
    assert.deepEqual((await of("plot")).at, [0, 4]);
  },
);
