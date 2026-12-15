// ResultsPlot over 50 million points (resultsBig.page.tsx) stays smooth: each trace is thinned for the screen from its
// pyramid (min and max per pixel), so a zoom or a pan draws as fast at 50 million points as at five thousand. The
// plot's draws while the wheel zooms and a drag pans stay short. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("ResultsPlot: fifty million points stay smooth to zoom and pan", {
  skip: NO_CHROMIUM,
  timeout: 170_000,
}, async () => {
  const c = await openChromium("results-big", { width: 1200, height: 600 });
  try {
    await c.navigate(await c.bundle("test/plot/resultsBig.page.tsx", { body: "margin:0" }));
    assert.ok(await c.until("window.big?.built > 0", 600, 100), "the plot drew");
    const built = await c.ev<number>("window.big.built");
    const r = await c.ev<{ x: number; y: number; w: number; h: number }>(
      `(() => { const r = document.querySelector(".u-over").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
    );
    const span = async () =>
      (await c.ev<string>(`document.querySelector(".pb-results").dataset.span`)).split(" ").map(Number);
    assert.deepEqual(await span(), [0, 999.9999]);
    // the wheel zooms in and part way out, then a drag pans
    const gesture = async (record: boolean) => {
      await c.ev(`window.big.recording = ${record}`);
      for (let k = 0; k < 12; k++) {
        await c.send("Input.dispatchMouseEvent", {
          type: "mouseWheel",
          x: cx,
          y: cy,
          deltaX: 0,
          deltaY: k < 8 ? -200 : 200,
        });
        await sleep(30);
      }
      const mouse = (type: string, x: number) =>
        c.send("Input.dispatchMouseEvent", { type, x, y: cy, button: "left", buttons: 1, clickCount: 1 });
      await mouse("mousePressed", cx);
      for (let k = 1; k <= 20; k++) {
        await mouse("mouseMoved", cx - k * 15);
        await sleep(16);
      }
      await mouse("mouseReleased", cx - 300);
      await sleep(100);
      await c.ev("window.big.recording = false");
    };
    const cx = r.x + r.w / 2,
      cy = r.y + r.h / 2;
    // The first draws pay for the JIT and the caches (and, on a busy runner, whoever else is running): a warm-up pass
    // goes unmeasured, then two recorded passes give a median and a 90th percentile over twice the draws (#346).
    await gesture(false);
    await c.ev("window.big.draws.length = 0; window.big.frames.length = 0");
    await gesture(true);
    await gesture(true);
    const at = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * q)];
    const p90 = (xs: number[]) => at(xs, 0.9);
    const draws = await c.ev<number[]>("window.big.draws");
    const frames = await c.ev<number[]>("window.big.frames");
    // The draws are the plot's own work; the frames also count what else the machine runs (on CI, other tests'
    // browsers), so they are only logged.
    console.log(
      `first draw ${built.toFixed(0)} ms; ${draws.length} draws, 90th percentile ${p90(draws).toFixed(1)} ms; ` +
        `${frames.length} frames, 90th percentile ${p90(frames).toFixed(1)} ms`,
    );
    assert.ok(draws.length > 10, "the plot drew while zoomed and panned");
    // What it guards: a draw thins from the pyramid, so it costs the screen's pixels, never the 50 million points
    // (drawing them all takes seconds). The median is the draw itself and is steady even when the runner is busy; the
    // 90th percentile keeps its 40 ms where the machine is quiet, and on CI (shared runners stall a few draws) gets
    // 100 ms, still far under what drawing the points would take.
    const med = at(draws, 0.5);
    assert.ok(med < 20, `the median draw is ${med.toFixed(1)} ms`);
    const limit = process.env.CI ? 100 : 40;
    assert.ok(p90(draws) < limit, `the 90th percentile draw is ${p90(draws).toFixed(1)} ms (limit ${limit})`);
    const s = await span();
    assert.ok(s[1] - s[0] < 999 && s[0] > 0, `zoomed and panned: ${s}`);
    assert.deepEqual(await c.ev("window.big.errors"), []);
  } finally {
    await c.close();
  }
});
