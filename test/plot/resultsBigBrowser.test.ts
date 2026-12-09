// ResultsPlot over 50 million points (resultsBig.page.tsx) stays smooth: each trace is thinned for the screen from its
// pyramid (min and max per pixel), so a zoom or a pan draws as fast at 50 million points as at five thousand. The
// frames while the wheel zooms and a drag pans stay short. Skipped where no Chromium is installed.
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
    await c.ev("window.big.recording = true");
    const cx = r.x + r.w / 2,
      cy = r.y + r.h / 2;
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
    const frames = (await c.ev<number[]>("window.big.frames")).sort((a, b) => a - b);
    const p90 = frames[Math.floor(frames.length * 0.9)];
    console.log(`first draw ${built.toFixed(0)} ms; ${frames.length} frames, 90th percentile ${p90.toFixed(1)} ms`);
    assert.ok(frames.length > 20, "frames were drawn");
    assert.ok(p90 < 50, `the 90th percentile frame is ${p90.toFixed(1)} ms`);
    const s = await span();
    assert.ok(s[1] - s[0] < 999 && s[0] > 0, `zoomed and panned: ${s}`);
    assert.deepEqual(await c.ev("window.big.errors"), []);
  } finally {
    await c.close();
  }
});
