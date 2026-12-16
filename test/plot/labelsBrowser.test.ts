// A plot's labels stay whole (paperboat-ui#429), in Chromium at a narrow width (labels.page.tsx): nothing a canvas
// writes reaches past it, at the full view and zoomed far into one point; the y axis title sits in the middle of its
// axis; a legend stays off the tick labels; and a live run's frame doesn't move with every sample. LABEL_SHOTS=<dir>
// saves the page, light and dark. Skipped where no Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a plot's labels are whole and its frame still", { skip: NO_CHROMIUM, timeout: 150_000 }, async () => {
  const c = await openChromium("labels", { width: 640, height: 1300, args: ["--allow-file-access-from-files"] });
  try {
    await c.resize(640, 1300);
    await c.navigate(await c.bundle("test/plot/labels.page.tsx"));
    assert.ok(await c.until(`document.querySelectorAll("canvas").length === 10`), "the plots");
    await sleep(500);
    assert.ok((await c.ev<number>("written()")) > 50, "the labels were seen");
    assert.deepEqual(await c.ev("outside()"), [], "at the full view");

    // the y axis title: its text in the middle of the axis
    const off = await c.ev<number>(
      `(() => { const el = document.querySelector("#figure-long .pb-plot2d-ylabel"); const r = document.createRange(); r.selectNodeContents(el); const a = r.getBoundingClientRect(), b = el.getBoundingClientRect(); return Math.abs(a.y + a.height / 2 - (b.y + b.height / 2)); })()`,
    );
    assert.ok(off < 2, `the y title is ${off} px off the middle`);

    // a legend in the north west: past the y tick labels, inside the frame
    for (const which of ["long", "negative", "powers"]) {
      const [legend, plot] = await c.ev<number[]>(
        `["#figure-${which} .pb-plot2d-legend", "#figure-${which} .u-over"].map((s) => document.querySelector(s).getBoundingClientRect().x)`,
      );
      assert.ok(legend >= plot, `${which}: the legend at ${legend}, the frame at ${plot}`);
    }

    // one point, zoomed far in with the wheel, and Home: the frame where it was
    const over = () =>
      c.ev<{ x: number; y: number; w: number; h: number }>(
        `(() => { const r = document.querySelector("#point .u-over").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
      );
    const home = await over();
    await c.ev("clear()");
    for (let i = 0; i < 30; i++) {
      const r = await over();
      await c.send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x: r.x + r.w / 2,
        y: r.y + r.h / 2,
        deltaX: 0,
        deltaY: -100,
      });
      await sleep(30);
    }
    await sleep(300);
    assert.ok((await over()).x > home.x, "the y axis made room for its longer labels");
    assert.deepEqual(await c.ev("outside()"), [], "zoomed far in");
    await c.ev(`document.querySelector('#point button[aria-label^="Home"]').click()`);
    await sleep(300);
    assert.deepEqual(await over(), home, "Home");

    // a live run, its window moving over a sine: the frame holds; the signal far from zero: the labels grow, once
    const frame = () => c.ev<number>(`document.querySelector("#live .u-over").getBoundingClientRect().x`);
    const places = async (from: number, offset: number) => {
      const seen: number[] = [];
      for (let n = from; n < from + 600; n += 15) {
        await c.ev(`show(${n}, ${offset})`);
        await sleep(40);
        seen.push(await frame());
      }
      return seen.filter((x, i) => i && x !== seen[i - 1]).length;
    };
    await c.ev("clear()");
    assert.ok((await places(40, 0)) <= 1, "the frame holds while data streams in");
    const before = await frame();
    assert.ok((await places(700, -123456)) <= 2, "and after it grew");
    assert.ok((await frame()) > before, "the longer labels have room");
    assert.deepEqual(await c.ev("outside()"), [], "while data streams in");
    assert.deepEqual(await c.ev("errors"), []);

    for (const theme of ["light", "dark"]) {
      await c.ev(`document.documentElement.dataset.theme = "${theme}"`);
      await sleep(500);
      c.save("LABEL_SHOTS", `labels-${theme}`, await c.shot());
    }
  } finally {
    await c.close();
  }
});
