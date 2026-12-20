import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

const options = { skip: NO_CHROMIUM, timeout: 120_000 };

async function waitIdle(browser: Awaited<ReturnType<typeof openChromium>>) {
  let previous = await browser.ev<number>("window.graphDrawStrokes");
  for (let i = 0; i < 80; i++) {
    await sleep(200);
    const next = await browser.ev<number>("window.graphDrawStrokes");
    if (next === previous) return true;
    previous = next;
  }
  return false;
}

test("weighted note graph renders in both themes and keeps mounted interactions", options, async () => {
  const browser = await openChromium("graph-link-strength", { width: 1100, height: 760 });
  try {
    const page = await browser.bundle("test/graphBrowser.page.tsx", {
      body: "margin:0; width:100%; height:100%;",
      root: "width:100%; height:100%;",
      head: `<style>
        html,body,#root{width:100%;height:100%;margin:0}
        body{font:var(--size-sm) var(--font-sans);color:var(--text);background:var(--surface)}
        .graphs{box-sizing:border-box;width:100%;height:100%;padding:14px;display:grid;grid-template-columns:2fr 1fr;gap:14px}
        section{min-width:0;display:grid;grid-template-rows:auto 1fr;gap:8px}
        h1{font:600 var(--size-md) var(--font-display);margin:0;color:var(--text)}
        .main-graph,.local-graph{min-height:0;border:1px solid var(--line);border-radius:var(--radius-lg);overflow:hidden}
      </style>`,
    });
    await browser.navigate(page);
    await browser.resize(1100, 760, 1);
    assert.ok(await browser.until("window.graphTest && window.graphDrawStrokes > 0", 100, 100), "both graphs draw");
    assert.ok(await waitIdle(browser), "the initial layout animation stops");

    for (const theme of ["light", "dark"] as const)
      for (const count of [1, 3, 20]) {
        await browser.ev(`window.graphTest.theme('${theme}'); window.graphTest.setCount(${count}); true`);
        assert.ok(await browser.until(`window.graphTest.count() === ${count}`, 50, 20), `count ${count} is mounted`);
        assert.ok(await waitIdle(browser), `count ${count} settles in ${theme}`);
        browser.save("GRAPH_SHOTS", `graph-count-${count}-${theme}`, await browser.shot());
      }

    for (const theme of ["light", "dark"] as const) {
      await browser.ev(`window.graphTest.theme('${theme}'); window.graphTest.setCount(20); true`);
      assert.ok(await waitIdle(browser), `strong link settles in ${theme}`);
      assert.equal(await browser.ev<boolean>("window.graphTest.hover(0)"), true, "the main note can be hovered");
      await sleep(100);
      browser.save("GRAPH_SHOTS", `graph-hover-${theme}`, await browser.shot());
      assert.equal(await browser.ev<boolean>("window.graphTest.hover(1)"), true, "a local note can be hovered");
      await sleep(100);
      browser.save("GRAPH_SHOTS", `graph-local-hover-${theme}`, await browser.shot());
    }

    await browser.ev("window.graphTest.theme('light'); window.graphTest.setCount(1); true");
    assert.ok(await waitIdle(browser), "count decreases to one and stops");
    await browser.ev("window.graphTest.zoom(100000); true");
    await sleep(100);
    const minScale = await browser.ev<number>("window.graphTest.scale(0)");
    assert.ok(Math.abs(minScale - 0.05) < 0.001, `minimum zoom is ${minScale}`);
    await browser.ev("window.graphTest.setCount(20); true");
    assert.ok(await waitIdle(browser), "count increases while mounted and stops");
    const keptScale = await browser.ev<number>("window.graphTest.scale(0)");
    assert.ok(Math.abs(keptScale - minScale) < 0.001, `count changes preserve zoom (${minScale} to ${keptScale})`);
    const minWidths = await browser.ev<number[]>("window.graphTest.widths(0)");
    assert.ok(
      minWidths.length > 0 && minWidths.every((width) => Math.abs(width - (1 + (2.5 * Math.log2(20)) / 6)) < 0.05),
    );

    await browser.ev("window.graphTest.zoom(-100000); true");
    await sleep(100);
    const maxScale = await browser.ev<number>("window.graphTest.scale(0)");
    assert.ok(Math.abs(maxScale - 4) < 0.001, `maximum zoom is ${maxScale}`);
    const maxWidths = await browser.ev<number[]>("window.graphTest.widths(0)");
    assert.ok(
      maxWidths.length > 0 && maxWidths.every((width) => Math.abs(width - (1 + (2.5 * Math.log2(20)) / 6)) < 0.05),
    );

    // Keep an actual pointer capture through a count edit, then move and release the same note.
    const point = await browser.ev<{ x: number; y: number }>("window.graphTest.dots(0)[0]");
    assert.ok(point, "a node is available to drag");
    for (const [type, x, y, buttons] of [
      ["mouseMoved", point.x, point.y, 0],
      ["mousePressed", point.x, point.y, 1],
      ["mouseMoved", point.x + 30, point.y + 20, 1],
    ] as const)
      await browser.send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, pointerType: "mouse" });
    await browser.ev("window.graphTest.setCount(3); true");
    assert.ok(await browser.until("window.graphTest.count() === 3", 50, 20), "count edits while the note is held");
    await browser.send("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: point.x + 60,
      y: point.y + 30,
      button: "left",
      buttons: 1,
      pointerType: "mouse",
    });
    await browser.send("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: point.x + 60,
      y: point.y + 30,
      button: "left",
      buttons: 0,
      pointerType: "mouse",
    });
    assert.ok(await waitIdle(browser), "the dragged graph settles and stops");
    assert.equal(
      await browser.ev<string>("document.querySelector('.note-graph canvas').getAttribute('aria-label')"),
      "Notes: 6 notes, 6 links",
    );

    await browser.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    const beforeReducedEdit = await browser.ev<number>("window.graphDrawFrames");
    await browser.ev("window.graphTest.setCount(20); true");
    assert.ok(await browser.until("window.graphTest.count() === 20", 50, 20));
    assert.ok(await waitIdle(browser), "reduced-motion count changes still settle");
    const reducedFrames = (await browser.ev<number>("window.graphDrawFrames")) - beforeReducedEdit;
    assert.ok(reducedFrames <= 4, `reduced motion draws only the before and settled states (${reducedFrames} frames)`);
  } finally {
    await browser.close();
  }
});
