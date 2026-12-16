// A double-click in a zoomed plot brings back the full view (paperboat-ui#428), in Chromium (dblclick.page.tsx): in
// Plot2D, ResultsPlot and the Scope, after a wheel zoom, a pan and a box zoom; two quick drags from one spot are not
// one. The drag's pointer capture sends the double-click to the plot's host, past uPlot's plot area. Skipped where no
// Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CTRL, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a double-click in a zoomed plot goes Home", { skip: NO_CHROMIUM, timeout: 120_000 }, async () => {
  const c = await openChromium("dblclick", { width: 700, height: 860, args: ["--allow-file-access-from-files"] });
  try {
    await c.navigate(await c.bundle("test/plot/dblclick.page.tsx"));
    assert.ok(await c.until(`document.querySelectorAll(".u-over").length === 3`), "the plots");
    await c.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await sleep(500);
    const span = (which: string) => c.ev<string>(`span("${which}")`);
    const mouse = async (type: string, x: number, y: number, more: object = {}) => {
      await c.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, ...more });
    };
    const doubleClick = async (x: number, y: number) => {
      for (const clickCount of [1, 2]) {
        await mouse("mousePressed", x, y, { clickCount });
        await mouse("mouseReleased", x, y, { clickCount });
      }
      await sleep(250);
    };
    const drag = async (from: [number, number], to: [number, number], more: object = {}) => {
      await mouse("mousePressed", ...from, more);
      for (const k of [0.25, 0.5, 1])
        await mouse("mouseMoved", from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, {
          buttons: 1,
          ...more,
        });
      await mouse("mouseReleased", ...to, more);
      await sleep(250);
    };

    for (const which of ["#figure", "#results", "#scope"]) {
      const r = await c.ev<{ x: number; y: number; w: number; h: number }>(
        `(() => { const r = document.querySelector("${which} .u-over").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
      );
      const at = (fx: number, fy: number): [number, number] => [r.x + r.w * fx, r.y + r.h * fy];
      const home = await span(which);
      const zoomed = async (how: string) => {
        assert.notEqual(await span(which), home, `${which}: ${how} moved the view`);
        await doubleClick(...at(0.5, 0.5));
        assert.equal(await span(which), home, `${which}: a double-click after ${how}`);
      };

      // the wheel (Ctrl+wheel on the Scope's screen)
      const [wx, wy] = at(0.4, 0.5);
      const modifiers = which === "#scope" ? CTRL : 0;
      await c.send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x: wx,
        y: wy,
        deltaX: 0,
        deltaY: -300,
        modifiers,
      });
      await sleep(250);
      await zoomed("the wheel");

      await drag(at(0.5, 0.5), at(0.7, 0.5));
      await zoomed("a pan");

      await drag(at(0.3, 0.3), at(0.6, 0.7), { modifiers: CTRL });
      await zoomed("a box zoom");

      // a finger's double tap
      await c.send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x: wx,
        y: wy,
        deltaX: 0,
        deltaY: -300,
        modifiers,
      });
      await sleep(250);
      assert.notEqual(await span(which), home, `${which}: zoomed again`);
      const [x, y] = at(0.5, 0.5);
      for (let tap = 0; tap < 2; tap++) {
        await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await sleep(80);
      }
      await sleep(250);
      assert.equal(await span(which), home, `${which}: a double tap`);

      // two quick pans from one spot, which the browser counts as a double-click: the view stays where they took it
      await drag(at(0.5, 0.5), at(0.6, 0.5));
      const once = await span(which);
      await drag(at(0.5, 0.5), at(0.6, 0.5), { clickCount: 2 });
      assert.notEqual(await span(which), home, `${which}: two pans`);
      assert.notEqual(await span(which), once, `${which}: the second pan`);
      // and the next double-click, well after them, goes Home
      await mouse("mousePressed", ...at(0.5, 0.5));
      await mouse("mouseReleased", ...at(0.5, 0.5));
      await doubleClick(...at(0.5, 0.5));
      assert.equal(await span(which), home, `${which}: a double-click after two pans`);
    }
    assert.deepEqual(await c.ev("errors"), []);
  } finally {
    await c.close();
  }
});
