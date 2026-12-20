import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

const options = { skip: NO_CHROMIUM, timeout: 120_000 };
const width = (count: number) => 1 + (2.5 * Math.log2(count)) / 6;

async function waitIdle(browser: Awaited<ReturnType<typeof openChromium>>, count = 1, nodes = 6) {
  const expected = width(count);
  return browser.until(
    `window.graphPendingFrames === 0 && !document.querySelector('.note-graph-wait') && ` +
      `window.graphTest.dots(0).length === ${nodes + 2} && window.graphTest.dots(1).length === 6 && ` +
      `window.graphTest.widths(0).length > 0 && window.graphTest.widths(0).every((w) => Math.abs(w - ${expected}) < 0.05) && ` +
      `window.graphTest.widths(1).length > 0 && window.graphTest.widths(1).every((w) => Math.abs(w - ${expected}) < 0.05)`,
    1600,
    20,
  );
}

async function waitDraw(browser: Awaited<ReturnType<typeof openChromium>>, before: number) {
  return browser.until(`window.graphDrawFrames > ${before} && window.graphPendingFrames === 0`, 100, 20);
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
    assert.ok(await browser.until("window.graphTest && window.graphDrawStrokes > 0", 100, 20), "both graphs draw");
    assert.ok(await waitIdle(browser), "the initial layout animation stops");

    for (const theme of ["light", "dark"] as const)
      for (const count of [1, 3, 20]) {
        await browser.ev(`window.graphTest.theme('${theme}'); window.graphTest.setCount(${count}); true`);
        assert.ok(await browser.until(`window.graphTest.count() === ${count}`, 50, 20), `count ${count} is mounted`);
        assert.ok(await waitIdle(browser, count), `count ${count} settles in ${theme}`);
        browser.save("GRAPH_SHOTS", `graph-count-${count}-${theme}`, await browser.shot());
      }

    for (const theme of ["light", "dark"] as const) {
      await browser.ev(`window.graphTest.theme('${theme}'); window.graphTest.setCount(20); true`);
      assert.ok(await waitIdle(browser, 20), `strong link settles in ${theme}`);
      let before = await browser.ev<number>("window.graphDrawFrames");
      const at = theme === "light" ? 0 : 3;
      assert.equal(await browser.ev<boolean>(`window.graphTest.hover(0, ${at})`), true, "the main note can be hovered");
      assert.ok(await waitDraw(browser, before), "the main graph redraws on hover");
      browser.save("GRAPH_SHOTS", `graph-hover-${theme}`, await browser.shot());
      before = await browser.ev<number>("window.graphDrawFrames");
      assert.equal(await browser.ev<boolean>(`window.graphTest.hover(1, ${at})`), true, "a local note can be hovered");
      assert.ok(await waitDraw(browser, before), "the local graph redraws on hover");
      browser.save("GRAPH_SHOTS", `graph-local-hover-${theme}`, await browser.shot());
    }

    await browser.ev("window.graphTest.theme('light'); window.graphTest.setCount(1); true");
    assert.ok(await waitIdle(browser, 1), "count decreases to one and stops");
    let before = await browser.ev<number>("window.graphDrawFrames");
    await browser.ev("window.graphTest.zoom(100000); true");
    assert.ok(
      await browser.until(
        "Math.abs(window.graphTest.scale(0) - 0.05) < 0.001 && window.graphPendingFrames === 0",
        100,
        20,
      ),
    );
    assert.ok((await browser.ev<number>("window.graphDrawFrames")) > before, "zoom redraws the main graph");
    const minScale = await browser.ev<number>("window.graphTest.scale(0)");
    assert.ok(Math.abs(minScale - 0.05) < 0.001, `minimum zoom is ${minScale}`);
    await browser.ev("window.graphTest.setCount(20); true");
    assert.ok(await waitIdle(browser, 20), "count increases while mounted and stops");
    const keptScale = await browser.ev<number>("window.graphTest.scale(0)");
    assert.ok(Math.abs(keptScale - minScale) < 0.001, `count changes preserve zoom (${minScale} to ${keptScale})`);
    const minWidths = await browser.ev<number[]>("window.graphTest.widths(0)");
    assert.ok(
      minWidths.length > 0 && minWidths.every((width) => Math.abs(width - (1 + (2.5 * Math.log2(20)) / 6)) < 0.05),
    );

    before = await browser.ev<number>("window.graphDrawFrames");
    await browser.ev("window.graphTest.zoom(-100000); true");
    assert.ok(
      await browser.until(
        "Math.abs(window.graphTest.scale(0) - 4) < 0.001 && window.graphPendingFrames === 0",
        100,
        20,
      ),
    );
    assert.ok((await browser.ev<number>("window.graphDrawFrames")) > before, "zoom redraws at the maximum scale");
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
    assert.ok(await waitIdle(browser, 3), "the dragged graph settles and stops");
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
    assert.ok(await waitIdle(browser, 20), "reduced-motion count changes still settle");
    const reducedFrames = (await browser.ev<number>("window.graphDrawFrames")) - beforeReducedEdit;
    assert.ok(reducedFrames <= 4, `reduced motion draws only the before and settled states (${reducedFrames} frames)`);
  } finally {
    await browser.close();
  }
});

test("count edits finish the first layout in either motion mode", options, async () => {
  const browser = await openChromium("graph-link-strength-first-layout", { width: 1100, height: 760 });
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

    // Reference control: finish the same large initial layout at count one, then change its weight.
    await browser.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
    });
    await browser.navigate(`${page}?case=control#race`);
    assert.ok(
      await browser.until("window.graphTest && !!document.querySelector('.main-graph .note-graph-wait')", 500, 20),
    );
    const controlIdle = await waitIdle(browser, 1, 406);
    assert.ok(
      controlIdle,
      `the unchanged initial layout reaches its control state: ${JSON.stringify(
        await browser.ev(
          "({pending:window.graphPendingFrames,wait:document.querySelectorAll('.note-graph-wait').length,dots:window.graphTest.dots(0).length,local:window.graphTest.dots(1).length,widths:window.graphTest.widths(0),localWidths:window.graphTest.widths(1)})",
        ),
      )}`,
    );
    await browser.ev("window.graphTest.setCount(20); true");
    assert.ok(await browser.until("window.graphTest.count() === 20", 100, 20));
    assert.ok(await waitIdle(browser, 20, 406), "the settled control accepts the same count change");

    for (const mode of ["no-preference", "reduce"] as const) {
      await browser.send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: mode }],
      });
      await browser.navigate(`${page}?case=${mode}#race`);
      assert.ok(
        await browser.until(
          "window.graphTest && window.graphTest.count() === 1 && !!document.querySelector('.main-graph .note-graph-wait') && window.graphPendingFrames > 0",
          500,
          20,
        ),
        `${mode}: the first layout is visibly pending before the edit`,
      );
      await browser.ev("window.graphTest.reorder(); true");
      assert.ok(
        await browser.until(
          "window.graphTest.reversed() && !!document.querySelector('.main-graph .note-graph-wait')",
          100,
          20,
        ),
        `${mode}: reordered but otherwise redundant edges keep the first layout pending`,
      );
      await browser.ev("window.graphTest.setCount(3); true");
      assert.ok(await browser.until("window.graphTest.count() === 3", 100, 20), `${mode}: count reaches three`);
      await browser.ev("window.graphTest.setCount(20); true");
      assert.ok(await browser.until("window.graphTest.count() === 20", 100, 20), `${mode}: rapid count reaches twenty`);
      assert.ok(await waitIdle(browser, 20, 406), `${mode}: main and local layouts draw and go idle`);

      for (const which of [0, 1]) {
        const before = await browser.ev<number>("window.graphDrawFrames");
        assert.equal(
          await browser.ev<boolean>(`window.graphTest.hover(${which})`),
          true,
          `${mode}: graph ${which} accepts hover`,
        );
        assert.ok(await waitDraw(browser, before), `${mode}: graph ${which} redraws after hover`);
      }
    }
  } finally {
    await browser.close();
  }
});
