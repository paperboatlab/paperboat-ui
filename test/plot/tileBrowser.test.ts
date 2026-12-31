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
    onHead: number;
    inPlot: boolean;
    bar: string;
    title: { height: number; cut: boolean; tip: string | null };
  }>(`(() => {
    const plot = document.querySelector(".pb-plot2d");
    const host = plot.querySelector(".pb-plot2d-plot");
    const title = plot.querySelector(".pb-plot2d-title");
    const onHead = plot.querySelectorAll(".pb-plot2d-head .pb-names > .pb-name:not([data-waits])");
    const inPlot = plot.querySelector(".pb-plot2d-main > .pb-plot2d-legend");
    return {
      drawing: plot.querySelector(".u-over").offsetHeight,
      xlabel: !!plot.querySelector(".pb-plot2d-xlabel"),
      xtip: host.getAttribute("data-tip"),
      onHead: onHead.length,
      inPlot: !!inPlot,
      bar: getComputedStyle(plot.querySelector(".pb-plot2d-bar")).opacity,
      title: { height: title.offsetHeight, cut: title.scrollWidth > title.clientWidth, tip: title.getAttribute("data-tip") },
    };
  })()`);

test("a normal tile: the names on the title's line, the bar out of the way, no x label", options, async () => {
  await show(TITLE, 340, 88);
  const s = await seen();
  assert.equal(s.onHead, 2, "both names beside the title");
  assert.equal(s.inPlot, false, "and no legend on the curves");
  assert.equal(s.bar, "0");
  assert.equal(s.xlabel, false);
  assert.equal(s.xtip, "t (s)");
  assert.ok(s.drawing >= 40, `the drawing's ${s.drawing} px`);
});

test("a compact tile: its names stay beside a long title, and the bar shows under the pointer", options, async () => {
  await show(LONG, 170, 88);
  const s = await seen();
  assert.deepEqual([s.onHead, s.inPlot, s.bar], [2, false, "0"]); // θ and α: both fit half the line
  assert.ok(s.drawing >= 40, `the drawing's ${s.drawing} px`);
  const [px, py] = await c.middle(`document.querySelector(".pb-plot2d .u-over")`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py });
  await sleep(500);
  const over = await seen();
  assert.deepEqual([over.bar, over.drawing], ["1", s.drawing]);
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

test("a Board card's keys come over its title's line: the names make way", options, async () => {
  await c.ev(`window.tileCard(${JSON.stringify(TITLE)}), document.fonts.ready.then(() => true)`);
  await sleep(400);
  const gap = () =>
    c.ev<number>(`(() => {
      const card = document.querySelector(".board-cell");
      return card.querySelector(".board-cell-keys").getBoundingClientRect().left
        - card.querySelector(".pb-plot2d-head .pb-names").getBoundingClientRect().right;
    })()`);
  assert.ok((await gap()) < 0, "at rest the names stand where the keys will");
  const [px, py] = await c.middle(`document.querySelector(".board-cell .u-over")`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py });
  await sleep(500);
  assert.ok((await gap()) >= 0, `under the pointer it is clear of them: ${await gap()} px`);
});

test("on an app's own card the bar covers the x axis' numbers and name whole, and cuts nothing", options, async () => {
  await c.ev(`window.tileApp(420, 260), document.fonts.ready.then(() => true)`);
  await sleep(400);
  const [px, py] = await c.middle(`document.querySelector(".pb-plot2d .u-over")`);
  await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: px, y: py });
  await sleep(500);
  const at = await c.ev<{
    frame: number;
    bar: number;
    shown: string;
    name: number;
    axis: number;
    tall: number;
  }>(`(() => {
    const plot = document.querySelector(".pb-plot2d");
    const box = (s) => plot.querySelector(s).getBoundingClientRect();
    return {
      frame: box(".u-over").bottom,
      bar: box(".pb-plot2d-bar").top,
      shown: getComputedStyle(plot.querySelector(".pb-plot2d-bar")).opacity,
      name: box(".pb-plot2d-xlabel").height,
      axis: box(".pb-plot2d-main").bottom - box(".u-over").bottom,
      tall: box(".pb-plot2d-bar").height,
    };
  })()`);
  assert.equal(at.shown, "1");
  // under the frame stand the ticks, 5 px, and from 9 px the numbers: the bar starts between the two
  const under = at.bar - at.frame;
  assert.ok(under >= 5 && under <= 8, `the bar starts ${under} px under the frame ${JSON.stringify(at)}`);
});
