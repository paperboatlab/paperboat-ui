// A plot's maths in a vertical axis title, and its empty frame, in Chromium (title.page.tsx): a subscript sits below
// the line it follows, whichever way the title reads, the title stays in its column, and no dot shows where uPlot's
// select box waits (paperboat-ui#433). TITLE_SHOTS=<dir> saves the page, light and dark. Skipped where no Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

type Box = { x: number; y: number; width: number; height: number };
type Title = { column: Box; ink: Box; letter: Box; index: Box };

const title = (selector: string) => `(() => {
  const el = document.querySelector('${selector}');
  const box = (n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
  const all = document.createRange(); all.selectNodeContents(el);
  return { column: box(el), ink: box(all),
    letter: box(el.querySelector(".katex-html .msupsub").previousElementSibling), index: box(el.querySelector(".katex-html .msupsub .mtight")) };
})()`;
const mid = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

test("a vertical title's subscripts, and no dot in the frame's corner", {
  skip: NO_CHROMIUM,
  timeout: 90_000,
}, async () => {
  const c = await openChromium("title", { width: 660, height: 500, args: ["--allow-file-access-from-files"] });
  try {
    await c.resize(660, 500);
    await c.navigate(await c.bundle("test/plot/title.page.tsx"));
    assert.ok(await c.until(`document.querySelectorAll(".katex-html .msupsub").length === 4`), "the maths");
    await sleep(500);

    // up: read bottom to top, so "below the line" is to the right and "after" is above; down: the other way round
    for (const [selector, up] of [
      ["#two .pb-plot2d-ylabel", true],
      ["#two .pb-plot2d-ylabel2", false],
      ["#right .pb-plot2d-ylabel2", false],
      ["#heat .pb-plot2d-ylabel", true],
    ] as const) {
      const t = await c.ev<Title>(title(selector));
      const below = (mid(t.index).x - mid(t.letter).x) * (up ? 1 : -1);
      const after = (mid(t.letter).y - mid(t.index).y) * (up ? 1 : -1);
      assert.ok(below > 1, `${selector}: the subscript is ${below} px below its letter`);
      assert.ok(after > 2, `${selector}: and ${after} px after it`);
      assert.ok(Math.abs(mid(t.ink).x - mid(t.column).x) < 3, `${selector}: in its column`);
      assert.ok(Math.abs(mid(t.ink).y - mid(t.column).y) < 2, `${selector}: in the middle of the axis`);
      assert.equal(t.column.width, 16, `${selector}: the column's width`);
    }

    const select = () =>
      c.ev<Box[]>(
        `[...document.querySelectorAll(".u-select")].map((n) => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })`,
      );
    for (const s of await select()) assert.deepEqual([s.width, s.height], [0, 0], "an empty select box draws nothing");

    // a zoom box being dragged still shows its border
    await c.ev(`document.querySelector('#right .pb-plotbar button[data-tip^="Zoom"]').click()`);
    const r = await c.ev<Box>(
      `(() => { const r = document.querySelector("#right .u-over").getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
    );
    const mouse = (type: string, kx: number, ky: number) =>
      c.send("Input.dispatchMouseEvent", {
        type,
        x: r.x + r.width * kx,
        y: r.y + r.height * ky,
        button: "left",
        buttons: type === "mouseReleased" ? 0 : 1,
        clickCount: 1,
      });
    await mouse("mousePressed", 0.2, 0.2);
    await mouse("mouseMoved", 0.6, 0.6);
    await sleep(100);
    assert.equal(
      await c.ev(`getComputedStyle(document.querySelector("#right .u-select")).borderTopStyle`),
      "dashed",
      "the zoom box",
    );
    await mouse("mouseReleased", 0.6, 0.6);

    for (const theme of ["light", "dark"]) {
      await c.ev(`document.documentElement.dataset.theme = "${theme}"`);
      await sleep(500);
      c.save("TITLE_SHOTS", `title-${theme}`, await c.shot());
    }
  } finally {
    await c.close();
  }
});
