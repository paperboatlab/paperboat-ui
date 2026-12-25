// Plot2D's frame stays a whole line when the last curve is dashed, in Chromium (frame.page.tsx): uPlot leaves that
// curve's pattern on the canvas, and what is drawn after it took it. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a dashed curve leaves the plot's frame whole", { skip: NO_CHROMIUM, timeout: 60_000 }, async () => {
  const c = await openChromium("frame", { width: 600, height: 400 });
  try {
    await c.navigate(await c.bundle("test/plot/frame.page.tsx"));
    assert.ok(await c.until(`!!document.querySelector("canvas")`), "the plot");
    await sleep(300);
    // the parts of the frame's top edge with no ink, its row taken as the most inked of those around the plot's top
    const gaps = await c.ev<number>(`(() => {
      const canvas = document.querySelector(".pb-plot2d canvas");
      const c = canvas.getBoundingClientRect(), o = document.querySelector(".u-over").getBoundingClientRect();
      const left = Math.round(o.left - c.left) + 2, top = Math.round(o.top - c.top), width = Math.floor(o.width) - 4;
      return Math.min(...[-1, 0, 1].map((d) => {
        const row = canvas.getContext("2d").getImageData(left, top + d, width, 1).data;
        return row.filter((v, i) => i % 4 === 3 && v === 0).length;
      }));
    })()`);
    assert.equal(gaps, 0);
  } finally {
    await c.close();
  }
});
