// Neighbouring ticks never share a label (paperboat-ui#432), in Chromium (ticks.page.tsx): large values in a narrow
// range in every plot of the kit, at rest and while data streams in; the pointer's and the cursors' readouts keep the
// digits too. TICK_SHOTS=<dir> saves the page, light and dark. Skipped where no Chromium is.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("neighbouring ticks never share a label", { skip: NO_CHROMIUM, timeout: 150_000 }, async () => {
  const c = await openChromium("ticks", { width: 940, height: 1100, args: ["--allow-file-access-from-files"] });
  try {
    await c.resize(940, 1100);
    await c.navigate(await c.bundle("test/plot/ticks.page.tsx"));
    assert.ok(await c.until(`document.querySelectorAll("canvas").length >= 6`), "the plots");
    await sleep(600);
    assert.ok((await c.ev<number>("written()")) > 40, "the labels were seen");
    assert.deepEqual(await c.ev("repeats()"), []);
    assert.deepEqual(await c.ev("touching()"), []);

    // the pointer's readout: two places along x, two different times
    const read = async (selector: string, fx: number) => {
      const r = await c.ev<{ x: number; y: number; w: number; h: number }>(
        `(() => { const r = document.querySelector("${selector} .u-over").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
      );
      await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r.x + r.w * fx, y: r.y + r.h / 2 });
      await sleep(150);
    };
    const figure = () => c.ev<string>(`document.querySelector("#figure .pb-plot2d-readout").textContent`);
    await read("#figure", 0.3);
    const a = await figure();
    await read("#figure", 0.7);
    assert.notEqual(await figure(), a);
    assert.match(a, /x=1\.0000\d+e\+5.*y=-1\.2345[56]\d\d+e\+5/);
    const box = () => c.ev<string>(`document.querySelector("#results .pb-results-box").textContent`);
    await read("#results", 0.3);
    const b = await box();
    await read("#results", 0.7);
    assert.notEqual(await box(), b);
    assert.match(b, /t 1\.0000\d+e\+5 s.*-1\.2345[56]\d\d+e\+5 Pa/);

    // a live run, its window moving: distinct at every step, and the frame holds
    const frame = () => c.ev<number>(`document.querySelector("#live .u-over").getBoundingClientRect().x`);
    const places: number[] = [];
    for (let n = 60; n < 660; n += 20) {
      await c.ev("clear()");
      await c.ev(`show(${n})`);
      await sleep(70);
      assert.deepEqual(
        (await c.ev<string[]>("repeats()")).filter((r) => r.startsWith("live")),
        [],
        `at ${n} samples`,
      );
      places.push(await frame());
    }
    assert.ok(places.filter((x, i) => i && x !== places[i - 1]).length <= 2, `the frame moved: ${places}`);
    assert.deepEqual(await c.ev("errors"), []);

    for (const theme of ["light", "dark"]) {
      await c.ev(`document.documentElement.dataset.theme = "${theme}"`);
      await sleep(500);
      c.save("TICK_SHOTS", `ticks-${theme}`, await c.shot());
    }
  } finally {
    await c.close();
  }
});
