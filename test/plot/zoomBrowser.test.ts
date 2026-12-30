// The plots on a zoomed page, in Chromium (zoom.page.tsx): at a tab's interface scale and in a box zoomed as a Board's
// page is, the pointer reads, zooms, pans and drags the trigger's level where it stands, as it does with no zoom, and the
// canvas has the screen's pixels. Skipped where no Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CTRL, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

/** What a browser tab's interface scale and a zoomed box come to. */
const ZOOMS: [scale: number, box: number][] = [
  [1, 1],
  [1.25, 1],
  [0.75, 1],
  [1, 1.5],
  [1, 0.6],
];

test("the pointer is where it stands and the plot is sharp, at any zoom", {
  skip: NO_CHROMIUM,
  timeout: 180_000,
}, async () => {
  const c = await openChromium("plot-zoom", { width: 1100, height: 1300, args: ["--allow-file-access-from-files"] });
  try {
    const url = await c.bundle("test/plot/zoom.page.tsx");
    const mouse = async (type: string, [x, y]: [number, number], more: object = {}) => {
      await c.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, ...more });
    };
    const drag = async (from: [number, number], to: [number, number], more: object = {}) => {
      await mouse("mousePressed", from, more);
      for (const k of [0.25, 0.5, 1])
        await mouse("mouseMoved", [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k], {
          buttons: 1,
          ...more,
        });
      await mouse("mouseReleased", to, more);
      await sleep(250);
    };
    /** Each plot's answer to the same gestures, at the same places of its area: numbers out of what it shows. */
    const gestures = async (scale: number, box: number) => {
      await c.navigate(url);
      assert.ok(await c.until(`document.querySelectorAll(".u-over").length === 3`), "the plots");
      await c.ev(`zoom(${scale}, ${box}), null`);
      // the plots are drawn anew, later on a slow machine
      await c.until(
        `[...document.querySelectorAll(".u-wrap canvas")].every((k) => Math.abs(k.width / (k.getBoundingClientRect().width * devicePixelRatio) - 1) < 0.01)`,
        200,
      );
      await sleep(700);
      const answers: Record<string, number[]> = {};
      const numbers = (text: string) => (text.match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number);
      for (const which of ["#figure", "#results", "#scope"]) {
        const r = await c.ev<{ x: number; y: number; w: number; h: number }>(
          `(() => { const r = document.querySelector("${which} .u-over").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
        );
        const at = (fx: number, fy: number): [number, number] => [r.x + r.w * fx, r.y + r.h * fy];
        const span = async () => numbers(await c.ev<string>(`span("${which}")`));
        const sharp = await c.ev<number>(
          `(() => { const k = document.querySelector("${which} .u-wrap canvas"); return k.width / (k.getBoundingClientRect().width * devicePixelRatio); })()`,
        );
        assert.ok(
          Math.abs(sharp - 1) < 0.01,
          `${which} at ${scale} x ${box}: ${sharp} canvas pixels for one of the screen`,
        );

        if (which === "#scope") {
          // the level's handle: at the plot's right edge, at level 0 (the middle)
          await drag([r.x + r.w - 6 * scale * box, r.y + r.h * 0.5], at(0.9, 0.25));
          answers.level = [await c.ev<number>("level")];
          continue;
        }
        await mouse("mouseMoved", at(0.3, 0.6), { button: "none" });
        await sleep(200);
        answers[`${which} hover`] = numbers(
          await c.ev<string>(
            `[...document.querySelectorAll("${which} :is(.pb-results-box.hover, .pb-plot2d-readout)")].map((e) => e.textContent).join(" ")`,
          ),
        );
        await c.send("Input.dispatchMouseEvent", {
          type: "mouseWheel",
          x: at(0.3, 0.6)[0],
          y: at(0.3, 0.6)[1],
          deltaX: 0,
          deltaY: -300,
        });
        await sleep(250);
        answers[`${which} wheel`] = await span();
        await drag(at(0.2, 0.2), at(0.8, 0.8), { modifiers: CTRL });
        answers[`${which} box`] = await span();
        await drag(at(0.5, 0.5), at(0.7, 0.5));
        answers[`${which} pan`] = await span();
      }
      assert.deepEqual(await c.ev("errors"), [], `at ${scale} x ${box}`);
      return answers;
    };

    const plain = await gestures(1, 1);
    for (const [name, n] of Object.entries(plain)) assert.ok(n.length, `${name}: something to compare`);
    for (const [scale, box] of ZOOMS.slice(1)) {
      const zoomed = await gestures(scale, box);
      for (const [name, n] of Object.entries(plain)) {
        // a range is a pair: held to a fiftieth of its axis, as a mouse is told of in whole screen pixels
        const range = !name.endsWith("hover") && name !== "level";
        const off = (i: number) => (range ? (n[i | 1] - n[i & ~1]) * 0.02 : 0.02);
        const said = `${name} at ${scale} x ${box}: ${zoomed[name]} for ${n}`;
        assert.equal(zoomed[name].length, n.length, said);
        n.forEach((v, i) => assert.ok(Math.abs(zoomed[name][i] - v) <= off(i), said));
      }
    }
  } finally {
    await c.close();
  }
});
