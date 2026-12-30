// A figure on a small card (Plot2D `tile`; tile.page.tsx), in Chromium: the drawing keeps the card. Skipped where no
// Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

let c: Chromium;
before(async () => {
  if (NO_CHROMIUM) return;
  c = await openChromium("tile", { width: 900, height: 500 });
  await c.navigate(await c.bundle("test/plot/tile.page.tsx", { body: "margin:0" }));
  assert.ok(await c.until("typeof window.tileShow === 'function'"), "the page");
});
after(async () => c?.close());

const options = { skip: NO_CHROMIUM, timeout: 120_000 };
const TITLE = "LQR on the model";
const LONG = "E4: LQR on the identified model";

const show = async (title: string, width: number, height: number) => {
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 800, y: 450 });
  await c.ev(`window.tileShow(${JSON.stringify(title)}, ${width}, ${height}), document.fonts.ready.then(() => true)`);
  await sleep(300);
};
const seen = () =>
  c.ev<{
    drawing: number;
    xlabel: boolean;
    xtip: string | null;
    beside: boolean;
    inPlot: string | null;
    bar: string;
    title: { height: number; cut: boolean; tip: string | null };
  }>(`(() => {
    const plot = document.querySelector(".pb-plot2d");
    const host = plot.querySelector(".pb-plot2d-plot");
    const title = plot.querySelector(".pb-plot2d-title");
    const beside = plot.querySelector(".pb-plot2d-legend.beside");
    const inPlot = plot.querySelector(".pb-plot2d-main > .pb-plot2d-legend");
    return {
      drawing: plot.querySelector(".u-over").offsetHeight,
      xlabel: !!plot.querySelector(".pb-plot2d-xlabel"),
      xtip: host.getAttribute("data-tip"),
      beside: !!beside && !beside.classList.contains("away"),
      inPlot: inPlot && getComputedStyle(inPlot).opacity,
      bar: getComputedStyle(plot.querySelector(".pb-plot2d-bar")).opacity,
      title: { height: title.offsetHeight, cut: title.scrollWidth > title.clientWidth, tip: title.getAttribute("data-tip") },
    };
  })()`);

test("a normal tile: the legend on the title's line, the bar out of the way, no x label", options, async () => {
  await show(TITLE, 340, 88);
  const s = await seen();
  assert.equal(s.beside, true, "the legend beside the title");
  assert.equal(s.inPlot, null, "and none on the curves");
  assert.equal(s.bar, "0");
  assert.equal(s.xlabel, false);
  assert.equal(s.xtip, "t (s)");
  assert.ok(s.drawing >= 40, `the drawing's ${s.drawing} px`);
});

test("a compact tile: the legend and the bar show under the pointer", options, async () => {
  await show(LONG, 170, 88);
  const s = await seen();
  assert.deepEqual([s.beside, s.inPlot, s.bar], [false, "0", "0"]);
  assert.ok(s.drawing >= 40, `the drawing's ${s.drawing} px`);
  const [px, py] = await c.middle(`document.querySelector(".pb-plot2d .u-over")`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py });
  await sleep(500);
  const over = await seen();
  assert.deepEqual([over.inPlot, over.bar, over.drawing], ["1", "1", s.drawing]);
});

test("the keys in the plot show the bar too", options, async () => {
  await show(TITLE, 340, 88);
  await c.ev(`document.querySelector(".pb-plot2d").focus(), true`);
  await sleep(500);
  assert.equal((await seen()).bar, "1");
});

test("the bar stays while its More is open, wherever the pointer is", options, async () => {
  await show(TITLE, 340, 88);
  await c.ev(`document.querySelector(".pb-plot2d .pb-plot-morekey").click(), true`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 800, y: 450 });
  await sleep(500);
  assert.equal((await seen()).bar, "1");
});

test("a title too long for its line is cut with dots and whole in its tooltip", options, async () => {
  await show(LONG, 110, 88);
  const { title } = await seen();
  assert.ok(title.height < 22, `one line, ${title.height} px`);
  assert.deepEqual([title.cut, title.tip], [true, LONG]);
});

test("a Board card's keys come over its title's line: the legend makes way", options, async () => {
  await c.ev(`window.tileCard(${JSON.stringify(TITLE)}), document.fonts.ready.then(() => true)`);
  await sleep(400);
  const gap = () =>
    c.ev<number>(`(() => {
      const card = document.querySelector(".board-cell");
      return card.querySelector(".board-cell-keys").getBoundingClientRect().left
        - card.querySelector(".pb-plot2d-legend.beside:not(.away)").getBoundingClientRect().right;
    })()`);
  assert.ok((await gap()) < 0, "at rest the legend stands where the keys will");
  const [px, py] = await c.middle(`document.querySelector(".board-cell .u-over")`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py });
  await sleep(500);
  assert.ok((await gap()) >= 0, `under the pointer it is clear of them: ${await gap()} px`);
});
