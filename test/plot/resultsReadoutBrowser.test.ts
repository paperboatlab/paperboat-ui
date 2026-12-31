// A results plot's hover readout and its cursors' box stay inside the plot, in Chromium (resultsReadout.page.tsx): the
// readout beside the pointer where there is room, and held at the plot's edge where there is none (a narrow plot, long
// names). Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

type Rect = { left: number; right: number };

test("a plot's readout and cursors' box are never cut at the plot's edges", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const c = await openChromium("results-readout", { width: 800, height: 660 });
  try {
    await c.navigate(await c.bundle("test/plot/resultsReadout.page.tsx"));
    assert.ok(await c.until("window.ready && document.querySelectorAll('.u-over').length === 2"), "the plots");
    for (const id of ["narrow", "wide"]) {
      for (const share of [0.02, 0.3, 0.55, 0.7, 0.98]) {
        const [x, y] = await c.ev<[number, number]>(
          `(() => { const r = document.querySelector('#${id} .u-over').getBoundingClientRect();
            return [r.x + r.width * ${share}, r.y + r.height / 2]; })()`,
        );
        await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
        const at = `#${id} [aria-label='Readout']`;
        // the readout of this place, not the one before it: the run is 1 s long, so the time is the share
        const here = `Math.abs(parseFloat(document.querySelector("${at}")?.textContent.slice(2)) - ${share}) < 0.03`;
        assert.ok(await c.until(here), `${id} at ${share}: the readout`);
        const [box, plot] = await c.ev<[Rect, Rect]>(
          `["${at}", "#${id} .pb-results-plot"].map((s) => document.querySelector(s).getBoundingClientRect().toJSON())`,
        );
        const where = `${id}, pointer at ${share}: ${box.left}..${box.right} in ${plot.left}..${plot.right}`;
        assert.ok(box.left >= plot.left && box.right <= plot.right, `cut: ${where}`);
        // where it fits beside the pointer it is beside it, not over it
        if (id === "wide") assert.ok(box.right < x || box.left > x, `over the pointer: ${where}`);
      }
    }
    // the cursors' box stays inside too
    for (const id of ["narrow", "wide"]) {
      await c.ev(`document.querySelector('#${id} .pb-results').focus(), true`);
      await c.key("c");
      const at = `#${id} [aria-label='Cursors']`;
      assert.ok(await c.until(`!!document.querySelector("${at}")`), `${id}: the cursors`);
      const [box, plot] = await c.ev<[Rect, Rect]>(
        `["${at}", "#${id} .pb-results-plot"].map((s) => document.querySelector(s).getBoundingClientRect().toJSON())`,
      );
      assert.ok(
        box.left >= plot.left && box.right <= plot.right,
        `${id} cursors cut: ${box.left}..${box.right} in ${plot.left}..${plot.right}`,
      );
    }
  } finally {
    await c.close();
  }
});
