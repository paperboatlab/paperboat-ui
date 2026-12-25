// Plot2D's legend with no place takes the corner that covers the least, in Chromium (legendPlace.page.tsx): when the
// plot is built and when its numbers change at Home, not while they keep coming, nor while the user is zoomed, nor for
// a curve hidden. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("the legend takes a free corner, and stays while numbers keep coming or the plot is zoomed", {
  skip: NO_CHROMIUM,
  timeout: 90_000,
}, async () => {
  const c = await openChromium("legend-place", { width: 700, height: 500 });
  try {
    await c.navigate(await c.bundle("test/plot/legendPlace.page.tsx"));
    assert.ok(await c.until(`!!document.querySelector(".pb-plot2d-legend")`), "the legend");
    const at = (corner: string, why: string) =>
      c.until(`window.corner() === "${corner}"`, 40).then((ok) => assert.ok(ok, why));
    const corner = () => c.ev<string>("window.corner()");
    // longer than the plot waits before it counts new numbers as alone
    const quiet = () => sleep(1300);

    await at("nw", "rising curves cover the top right: built at the top left");
    await quiet();
    await c.ev(`window.show({ up: false })`);
    assert.equal(await corner(), "ne", "falling curves cover the top left: at once to the top right");

    // a run: its first numbers are alone still, then it stays while they come, and chooses once they stop
    await quiet();
    assert.deepEqual(await c.ev(`window.run([true, false, true, false, true, false])`), ["nw"]);
    await at("ne", "once the numbers stop");

    // zoomed: it stays; Home again: it chooses
    await quiet();
    const over = await c.ev<{ x: number; y: number }>(
      `(() => { const r = document.querySelector(".u-over").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
    );
    await c.send("Input.dispatchMouseEvent", { type: "mouseWheel", ...over, deltaX: 0, deltaY: -240 });
    await sleep(200);
    await c.ev(`window.show({ up: true })`);
    await quiet();
    assert.equal(await corner(), "ne", "zoomed: it stays");
    await c.ev(`document.querySelector('.pb-plot2d button[aria-label="Home view"]').click()`);
    await at("nw", "Home: chosen for the numbers that came meanwhile");

    // a curve hidden by a click doesn't move the legend from under the pointer
    await c.ev(`document.querySelector(".pb-plot2d-legend button").click()`);
    await sleep(200);
    assert.equal(await corner(), "nw");

    // a place named is kept
    await c.ev(`window.show({ up: true, location: "northeast" })`);
    await quiet();
    assert.equal(await corner(), "ne");
    await c.ev(`window.show({ up: true, location: "best" })`);
    await at("nw", `"best" leaves the corner to the plot`);
  } finally {
    await c.close();
  }
});
