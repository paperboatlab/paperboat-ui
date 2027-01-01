import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// The kit's Board on a page of a fixed shape (Board's `page`; demo/boardPage.tsx): 12 by 8 cells on 1280 by 720, four
// cards of 6 by 4 that fill it.
// - it is zoomed as a whole to fit its box, at any size, and never scrolls;
// - the corner and a drag land in the cell under the pointer at 60 % and at 150 %, and the corner is its own size there;
// - nothing goes below the last row, and a change that would leave a card without room is not taken;
// - `bare`: no bar, size keys or cells until a card is dragged or resized, the corner only under the pointer.
// - a `live` card on a bare Board: its inside takes the pointer and the keys, a 10 px band round it drags it, the
//   corner lies over the band, two bands don't cross, and a finger held anywhere on it drags it.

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

test("bare, a live card: dragged by the band round it, its inside left alone", options, async () => {
  for (const at of [0.6, 1.5]) {
    await open(at, "&bare&live");
    await ev(`document.querySelector(".try-keys button").click()`);
    await page.until(`!!document.querySelector(".board-cell-band")`);
    await page.settle();
    const card = (id: string) => `.board-cell[data-card="${id}"]`;
    // what the pointer would be on at (x, y): "plot band", "plot inside", "plot corner" or "-"
    const on = (x: number, y: number) =>
      ev<string>(`(() => { const e = document.elementFromPoint(${x}, ${y}), c = e?.closest(".board-cell");
        if (!c) return "-";
        const part = e.closest(".board-cell-band") ? "band" : e.closest(".board-cell-grip") ? "corner" : "inside";
        return c.dataset.card + " " + part; })()`);
    const plot = await rect(card("plot")),
      part = await rect(card("part")),
      out = Math.min(5, (12 * at) / 2), // the kit's gap of 12 px, on this page
      y = plot.y + plot.h / 2;
    const band = await rect(`${card("plot")} .board-cell-band`);
    assert.ok(Math.abs(plot.x - band.x - out) < 0.5, `${plot.x - band.x} px outside at ${at}`);
    for (const [x, what] of [
      [plot.x - out + 0.7, "plot band"],
      [plot.x + 10 - out - 0.7, "plot band"],
      [plot.x + 10 - out + 0.7, "plot inside"],
      [plot.x + plot.w / 2, "plot inside"],
      [plot.x - out - 0.7, "-"],
    ] as const)
      assert.equal(await on(x, y), what, `at ${at}, ${x - plot.x} px into the card`);
    // between two cards each has its side of the gap
    const middle = (plot.x + plot.w + part.x) / 2;
    assert.equal(await on(middle - 0.7, y), out < 5 ? "plot band" : "-", `left of the gap's middle at ${at}`);
    assert.equal(await on(middle + 0.7, y), out < 5 ? "part band" : "-", `right of it at ${at}`);
    // the corner lies over the band
    const grip = await rect(`${card("plot")} .board-cell-grip`);
    assert.equal(await on(grip.x + grip.w / 2, grip.y + grip.h / 2), "plot corner");

    // the move pointer and the outline, only in the band
    const style = (selector: string, of: string) =>
      ev<string>(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).${of}`);
    assert.equal(await style(`${card("plot")} .board-cell-band`, "cursor"), "move");
    await mouse("mouseMoved", plot.x + 1, y);
    await page.until(`getComputedStyle(document.querySelector('${card("plot")} .board-cell-edge')).opacity === "1"`);
    await mouse("mouseMoved", plot.x + plot.w / 2, y);
    await page.until(`getComputedStyle(document.querySelector('${card("plot")} .board-cell-edge')).opacity === "0"`);

    // a drag that starts inside is the inside's own: no cells, nothing moves; one from the band moves the card
    const dragFrom = (selector: string, to: [number, number]) =>
      ev<number>(`(async () => {
        const src = document.querySelector(${JSON.stringify(selector)}), grid = document.querySelector(".board-grid");
        const dt = new DataTransfer(), r = src.getBoundingClientRect();
        const fire = (t, type, p) => t.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt, ...p }));
        const frame = () => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
        fire(src, "dragstart", { clientX: r.x + 2, clientY: r.y + 2 }); await frame();
        const at = { clientX: ${to[0]}, clientY: ${to[1]} };
        fire(grid, "dragover", at); await frame();
        const cells = document.querySelectorAll(".board-slot").length;
        fire(grid, "drop", at); fire(src, "dragend", {}); await frame();
        return cells;
      })()`);
    // (the cells are drawn only for the drag: their places are reckoned from the card's)
    const to: [number, number] = [plot.x + 4 * at, plot.y + plot.h + 40 * at];
    assert.equal(await ev(`document.querySelector('${card("plot")}').draggable`), false);
    assert.equal(await dragFrom(`${card("plot")} .board-cell-inside`, to), 0);
    assert.deepEqual((await of("plot")).at, [0, 0], `a drag from inside at ${at}`);
    assert.equal(await dragFrom(`${card("plot")} .board-cell-band`, to), 96);
    await page.settle();
    assert.notDeepEqual((await of("plot")).at, [0, 0], `a drag from the band at ${at}`);
  }
});

test("bare, a live card: its keys inside are its own, and a finger held on it drags it", options, async () => {
  await open(1, "&bare&live");
  await ev(`document.querySelector(".try-keys button").click()`);
  await page.until(`!!document.querySelector(".board-cell-band")`);
  await page.settle();
  const plot = () => rect(`.board-cell[data-card="plot"]`);
  // room to move: the four cards fill the page
  const grip = await rect(`.board-cell[data-card="plot"] .board-cell-grip`);
  await mouse("mouseMoved", grip.x + grip.w / 2, grip.y + grip.h / 2);
  await mouse("mousePressed", grip.x + grip.w / 2, grip.y + grip.h / 2, 1);
  await page.until(`document.querySelectorAll(".board-slot").length === 96`);
  const to = await cell(3, 2);
  await mouse("mouseMoved", ...to, 1);
  await mouse("mouseReleased", ...to);
  await page.settle();
  assert.deepEqual((await of("plot")).span, [4, 3]);
  // a press inside: the focus is inside, and the arrows leave the card where it is
  let p = await plot();
  await mouse("mouseMoved", p.x + p.w / 2, p.y + p.h / 2);
  await mouse("mousePressed", p.x + p.w / 2, p.y + p.h / 2, 1);
  await mouse("mouseReleased", p.x + p.w / 2, p.y + p.h / 2);
  assert.ok(await ev(`!!document.activeElement.closest('.board-cell[data-card="plot"] .board-cell-inside')`));
  await page.key("ArrowRight");
  await page.settle();
  assert.deepEqual((await of("plot")).at, [0, 0]);
  await ev(`document.querySelector('.board-cell[data-card="plot"]').focus()`);
  await page.key("ArrowRight");
  await page.settle();
  assert.deepEqual((await of("plot")).at, [1, 0]);

  await page.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  try {
    const touch = (type: string, x?: number, y?: number) =>
      page.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y }] });
    const hold = () => new Promise((done) => setTimeout(done, 450));
    const drag = async (wait: boolean) => {
      p = await plot();
      await touch("touchStart", p.x + p.w / 2, p.y + p.h / 2);
      if (wait) await hold();
      for (let i = 1; i <= 8; i++) await touch("touchMove", p.x + p.w / 2, p.y + p.h / 2 + i * 40);
      await touch("touchEnd");
      await page.settle();
    };
    // a swipe is not a drag; a finger that held first is
    await drag(false);
    assert.deepEqual((await of("plot")).at, [1, 0]);
    await drag(true);
    assert.equal((await of("plot")).at[1] > 0, true, "the held finger moved it down");
    assert.equal(await ev(`document.querySelectorAll(".board-slot").length`), 0);
  } finally {
    await page.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  }
});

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

test(
  "bare: hovering an editable card shows its full box outline alongside the corner, never when read-only",
  options,
  async () => {
    const before = (id: string) =>
      ev<{ content: string; opacity: string; boxShadow: string; pointerEvents: string; borderRadius: string }>(
        `(() => { const s = getComputedStyle(document.querySelector('.board-cell[data-card="${id}"]'), "::before");
          return { content: s.content, opacity: s.opacity, boxShadow: s.boxShadow, pointerEvents: s.pointerEvents, borderRadius: s.borderRadius }; })()`,
      );
    const gripOpacity = (id: string) =>
      ev<string>(`getComputedStyle(document.querySelector('.board-cell[data-card="${id}"] .board-cell-grip')).opacity`);

    // read-only bare Board: no box outline and no grip on hover
    await open(1, "&bare");
    const roBox = await rect(`.board-cell[data-card="plot"]`);
    await mouse("mouseMoved", roBox.x + roBox.w / 2, roBox.y + roBox.h / 2);
    await page.settle();
    assert.equal((await before("plot")).content, "none");
    assert.equal(await ev(`document.querySelectorAll('.board-cell-grip').length`), 0);

    // editable bare Board, plain (non-live) cards: hidden at rest, shown on hover alongside the corner
    await ev(`document.querySelector(".try-keys button").click()`);
    await page.until(`!!document.querySelector(".board-grid.arranging.bare")`);
    await mouse("mouseMoved", 1, 1);
    await page.settle();
    assert.equal(await gripOpacity("plot"), "0");
    assert.notEqual((await before("plot")).content, "none");
    assert.equal((await before("plot")).opacity, "0");

    const plot = await rect(`.board-cell[data-card="plot"]`);
    await mouse("mouseMoved", plot.x + plot.w / 2, plot.y + plot.h / 2);
    await page.until(
      `(() => { const s = getComputedStyle(document.querySelector('.board-cell[data-card="plot"]'), "::before"); return s.content !== "none" && s.opacity === "1"; })()`,
    );
    const shown = await before("plot");
    assert.equal(await gripOpacity("plot"), "1");
    assert.notEqual(shown.boxShadow, "none");
    assert.equal(shown.pointerEvents, "none");
    assert.equal(shown.borderRadius, "8px");

    // grip remains directly hit-testable above the box outline
    const grip = await rect(`.board-cell[data-card="plot"] .board-cell-grip`);
    assert.equal(
      await ev<boolean>(
        `!!document.elementFromPoint(${grip.x + grip.w / 2}, ${grip.y + grip.h / 2})?.closest('.board-cell-grip')`,
      ),
      true,
    );

    // keyboard focus-visible on the card uses the focus ring alone (no double border)
    await mouse("mouseMoved", 1, 1);
    await page.key("Tab");
    await ev(`document.querySelector('.board-cell[data-card="plot"]').focus()`);
    await page.settle();
    const focused = await ev<boolean>(
      `document.querySelector('.board-cell[data-card="plot"]').matches(':focus-visible')`,
    );
    assert.equal(focused, true);
    assert.equal((await before("plot")).opacity, "0");

    // editable bare Board, live cards: hovering inside shows the box outline with the grip,
    // while .board-cell-edge still stays hidden until hovering the edge band
    await open(1, "&bare&live");
    await ev(`document.querySelector(".try-keys button").click()`);
    await page.until(`!!document.querySelector(".board-cell-band")`);
    const live = await rect(`.board-cell[data-card="plot"]`);
    await mouse("mouseMoved", live.x + live.w / 2, live.y + live.h / 2);
    await page.until(
      `(() => { const s = getComputedStyle(document.querySelector('.board-cell[data-card="plot"]'), "::before"); return s.content !== "none" && s.opacity === "1"; })()`,
    );
    assert.equal(await gripOpacity("plot"), "1");
    assert.equal(
      await ev<string>(
        `getComputedStyle(document.querySelector('.board-cell[data-card="plot"] .board-cell-edge')).opacity`,
      ),
      "0",
    );
    await mouse("mouseMoved", live.x + 1, live.y + live.h / 2);
    await page.until(
      `getComputedStyle(document.querySelector('.board-cell[data-card="plot"] .board-cell-edge')).opacity === "1"`,
    );
    assert.equal((await before("plot")).opacity, "1");
  },
);
