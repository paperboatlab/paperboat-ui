// ResultsPlot over 50 million points (resultsBig.page.tsx) stays smooth: each trace is thinned for the screen from its
// pyramid (min and max per pixel), so a zoom or a pan draws as fast at 50 million points as at a tenth of them. The
// plot's draws while the wheel zooms and a drag pans stay short. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("ResultsPlot: fifty million points stay smooth to zoom and pan", {
  skip: NO_CHROMIUM,
  timeout: 170_000,
}, async () => {
  const c = await openChromium("results-big", { width: 1200, height: 900 });
  try {
    await c.resize(1200, 900);
    await c.navigate(await c.bundle("test/plot/resultsBig.page.tsx", { body: "margin:0" }));
    assert.ok(await c.until("window.big?.built > 0", 600, 100), "the plots drew");
    const built = await c.ev<number>("window.big.built");
    const span = async (id: string) =>
      (await c.ev<string>(`document.querySelector("#${id} .pb-results").dataset.span`)).split(" ").map(Number);
    assert.deepEqual(await span("big"), [0, 999.9999]);
    // one plot's gesture, from the full view: the wheel zooms in and part way out, then a drag pans
    const gesture = async (id: string, record: boolean) => {
      await c.ev(`document.querySelector('#${id} .pb-plotbar button[data-tip^="Fit"]').click()`);
      await sleep(100);
      const r = await c.ev<{ x: number; y: number; w: number; h: number }>(
        `(() => { const r = document.querySelector("#${id} .u-over").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
      );
      const cx = r.x + r.w / 2,
        cy = r.y + r.h / 2;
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
    // The first draws pay for the JIT and the caches: a warm-up pass goes unmeasured. Then the two plots take turns, so
    // what else a busy runner does falls on both, three times each (#346).
    const plots = ["big", "reference"];
    for (const id of plots) await gesture(id, false);
    await c.ev("window.big.frames.length = 0");
    for (let turn = 0; turn < 3; turn++) for (const id of plots) await gesture(id, true);
    const at = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * q)];
    const p90 = (xs: number[]) => at(xs, 0.9);
    const { big: draws, reference } = await c.ev<{ big: number[]; reference: number[] }>("window.big.draws");
    const frames = await c.ev<number[]>("window.big.frames");
    const med = at(draws, 0.5),
      ref = at(reference, 0.5);
    // The draws are the plot's own work; the frames also count what else the machine runs (on CI, other tests'
    // browsers), so they are only logged.
    console.log(
      `first draws ${built.toFixed(0)} ms; ${draws.length} draws, median ${med.toFixed(1)} ms, 90th percentile ` +
        `${p90(draws).toFixed(1)} ms; reference ${reference.length} draws, median ${ref.toFixed(1)} ms; ` +
        `${frames.length} frames, 90th percentile ${p90(frames).toFixed(1)} ms`,
    );
    assert.ok(draws.length > 10 && reference.length > 10, "the plots drew while zoomed and panned");
    // What it guards: a draw thins from the pyramid, so it costs the screen's pixels, never the 50 million points
    // (drawing them all takes seconds). The reference is the same plot with a tenth of them, timed in the same run: a
    // draw that reads the samples costs ten times more of that here than there, and a slow runner slows both alike
    // (healthy, this one takes 2.3 times the reference's median with the CPU at full, half or a quarter speed). A fixed
    // limit on the median alone failed on a slow CI runner (21.1 ms against 20).
    assert.ok(med < 4 * ref, `the median draw is ${med.toFixed(1)} ms, the reference's ${ref.toFixed(1)} ms`);
    // What both plots share can't show in that ratio, so fixed limits stay, above what a busy machine or a CI runner
    // takes: 40 ms for the median (12 ms here when quiet, 20 to 23 ms there), 40 ms for the 90th percentile and, on CI
    // (shared runners stall a few draws), 100 ms.
    assert.ok(med < 40, `the median draw is ${med.toFixed(1)} ms`);
    const limit = process.env.CI ? 100 : 40;
    assert.ok(p90(draws) < limit, `the 90th percentile draw is ${p90(draws).toFixed(1)} ms (limit ${limit})`);
    const s = await span("big");
    assert.ok(s[1] - s[0] < 999 && s[0] > 0, `zoomed and panned: ${s}`);
    assert.deepEqual(await c.ev("window.big.errors"), []);
  } finally {
    await c.close();
  }
});
