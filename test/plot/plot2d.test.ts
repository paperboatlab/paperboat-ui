// Plot2D in Chromium (plot2d.page.tsx): the row of legend entries, the bar and its keys, the hover readout, a pinned
// point, the A/B cursors, pan, wheel zoom and Fit, as a user drives them. PLOT2D_PIXELS=<file> writes a hash of the canvas at
// each step, to compare two builds of the figure pixel for pixel. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

type View = {
  limits: [number, number, number, number];
  y2lim?: [number, number];
  gridVisible: boolean;
  atHome: boolean;
};

test("Plot2D: legend, bar, keys, hover, pin, cursors, pan, wheel zoom and Fit", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("plot2d", { width: 800, height: 600, args: ["--allow-file-access-from-files"] });
  const { send, ev } = chrome;
  const pixels: Record<string, string> = {};
  try {
    await chrome.navigate(await chrome.bundle("test/plot/plot2d.page.tsx"));
    assert.ok(await chrome.until(`!!document.querySelector(".pb-plot2d canvas")`), "the figure");
    await chrome.settle();
    const noErrors = async () => assert.deepEqual(await ev("window.errors"), []);
    const snap = async (name: string) => {
      await sleep(50);
      pixels[name] = await ev<string>("window.pixels()");
    };
    const texts = (sel: string) =>
      ev<string[]>(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.trim())`);
    const has = (sel: string) => ev<boolean>(`!!document.querySelector(${JSON.stringify(sel)})`);
    const lastView = () => ev<View | null>("window.views.at(-1) ?? null");
    const box = await ev<{ x: number; y: number; w: number; h: number }>(
      `(() => { const r = document.querySelector(".pb-plot2d .u-over").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
    );
    const at = (fx: number, fy: number) => ({ x: box.x + box.w * fx, y: box.y + box.h * fy });
    const mouse = (type: string, p: { x: number; y: number }, extra: object = {}) =>
      send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, ...extra });
    const press = async (k: string) => {
      await ev(`document.querySelector(".pb-plot2d").focus()`);
      await chrome.key(k);
      await sleep(50);
    };
    await noErrors();
    await snap("start");

    // the title over the figure with a button for each legend entry, none in the plot; the axis labels; the bar
    assert.deepEqual(await texts(".pb-plot2d-above .pb-plot-name"), ["A response"]);
    assert.equal(await has(".pb-plot2d-title"), false);
    assert.ok((await texts(".pb-plot2d-xlabel")).includes("t [s]"));
    assert.deepEqual(await texts(".pb-plot2d-ylabel"), ["y"]);
    assert.deepEqual(await texts(".pb-plot2d-ylabel2"), ["r"]);
    assert.equal(await has(".pb-plot2d-legend"), false);
    assert.deepEqual(await texts(".pb-plot2d-above .pb-plot-signal"), ["sin", "cos", "ramp", "level"]);
    assert.deepEqual(await texts(".pb-plotbar button"), ["Move", "Zoom", "Fit", "Measure", "More"]);
    assert.equal(await has(".pb-plot2d-readout"), false);

    // a legend entry's button hides its curve and shows it again
    const signal = (k: number) => `document.querySelectorAll(".pb-plot2d-above .pb-plot-signal")[${k}]`;
    await ev(`${signal(0)}.click()`);
    assert.equal(await ev(`${signal(0)}.getAttribute("aria-pressed")`), "false");
    await snap("sin hidden");
    assert.notEqual(pixels["sin hidden"], pixels.start);
    await ev(`${signal(3)}.click()`);
    await snap("sin and level hidden");
    assert.notEqual(pixels["sin and level hidden"], pixels["sin hidden"]);
    await ev(`${signal(0)}.click()`);
    await ev(`${signal(3)}.click()`);
    await snap("shown again");
    assert.equal(pixels["shown again"], pixels.start);

    // hover: the crosshair and the readout, x, y and the right axis's y2
    await mouse("mouseMoved", at(0.3, 0.4));
    assert.ok(await chrome.until(`!!document.querySelector(".pb-plot-gap .pb-plot2d-readout")`));
    assert.ok(await chrome.until(`document.querySelector(".pb-plot2d-readout").textContent.includes("y2=")`));
    assert.match((await texts(".pb-plot2d-readout"))[0], /x=.*y=.*y2=/);
    await snap("hover");

    // a click pins the point under the pointer; Esc lets it go
    await mouse("mousePressed", at(0.3, 0.4), { button: "left", clickCount: 1 });
    await mouse("mouseReleased", at(0.3, 0.4), { button: "left", clickCount: 1 });
    assert.ok(await chrome.until(`!!document.querySelector(".pb-plot2d-readout.pinned .pb-plot2d-pin-clear")`));
    await snap("pinned");
    await press("Escape");
    assert.equal(await has(".pb-plot2d-readout.pinned"), false);
    await mouse("mouseMoved", { x: box.x - 40, y: box.y - 40 });
    assert.ok(await chrome.until(`!document.querySelector(".pb-plot2d-readout")`));

    // G: the grid off, told to onViewChange; again, on
    await press("g");
    assert.equal((await lastView())?.gridVisible, false);
    await snap("no grid");
    assert.notEqual(pixels["no grid"], pixels.start);
    await press("g");
    assert.equal((await lastView())?.gridVisible, true);

    // C: cursors A and B at a third and two thirds, a chip a curve or layer; C again, gone
    await press("c");
    assert.ok(await has(".pb-plot2d-readout.cursors"));
    const readout = (await texts(".pb-plot2d-readout"))[0];
    assert.match(readout, /A x=.*B x=.*Δx=.*1\/Δx=/);
    assert.deepEqual(
      (await texts(".pb-plot2d-readout .chip")).map((c) => c.split(":")[0]),
      ["sin", "cos", "ramp", "level"],
    );
    await snap("cursors");
    await press("c");
    assert.equal(await has(".pb-plot2d-readout.cursors"), false);

    // Measure does as C does, and says whether it is on
    const measure = `document.querySelector(".pb-plotbar [data-tip^=Measure]")`;
    await ev(`${measure}.click()`);
    assert.ok(await has(".pb-plot2d-readout.cursors"));
    assert.equal(await ev(`${measure}.getAttribute("aria-pressed")`), "true");
    await ev(`${measure}.click()`);
    assert.equal(await has(".pb-plot2d-readout.cursors"), false);

    // More: the grid's switch
    await ev(`document.querySelector(".pb-plot-morekey").click()`);
    assert.ok(await chrome.until(`!!document.querySelector(".pb-plot-pop [role=switch][aria-label=Grid]")`));
    await ev(`document.querySelector(".pb-plot-pop [role=switch]").click()`);
    assert.equal((await lastView())?.gridVisible, false);
    await ev(`document.querySelector(".pb-plot-pop [role=switch]").click()`);
    assert.equal((await lastView())?.gridVisible, true);
    await ev(`document.querySelector(".pb-plot-morekey").click()`);
    assert.ok(await chrome.until(`!document.querySelector(".pb-plot-pop")`));

    // Z: the box zoom tool, on and off
    await press("z");
    assert.ok(await has(".pb-plot2d-plot.tool-zoom"));
    await press("z");
    assert.equal(await has(".pb-plot2d-plot.tool-zoom"), false);

    // the wheel zooms in about the pointer: the view narrows and is no longer Home
    const home = (await lastView())!.limits;
    await mouse("mouseWheel", at(0.5, 0.5), { deltaX: 0, deltaY: -100 });
    assert.ok(await chrome.until(`window.views.at(-1)?.atHome === false`));
    const zoomed = (await lastView())!;
    assert.ok(zoomed.limits[1] - zoomed.limits[0] < home[1] - home[0], "x narrower");
    assert.ok(zoomed.limits[3] - zoomed.limits[2] < home[3] - home[2], "y narrower");
    assert.ok(zoomed.y2lim, "the right axis zooms with the left");
    assert.ok(await has(".pb-plotbar .pb-plot-away-from-home"));
    await snap("zoomed");

    // a drag pans: the view moves left as the pointer moves right
    await mouse("mousePressed", at(0.5, 0.5), { button: "left", clickCount: 1 });
    for (const f of [0.55, 0.6, 0.65, 0.7]) await mouse("mouseMoved", at(f, 0.5), { buttons: 1 });
    await mouse("mouseReleased", at(0.7, 0.5), { button: "left", clickCount: 1 });
    const panned = (await lastView())!;
    assert.ok(panned.limits[0] < zoomed.limits[0], "panned left");
    assert.ok(
      Math.abs(panned.limits[1] - panned.limits[0] - (zoomed.limits[1] - zoomed.limits[0])) < 1e-9,
      "the same width",
    );
    await snap("panned");

    // A: Home, the scripted view again
    await press("a");
    const back = (await lastView())!;
    assert.equal(back.atHome, true);
    assert.deepEqual(back.limits, home, "Home tells the view it went back to, not the one before");
    assert.equal(await has(".pb-plotbar .pb-plot-away-from-home"), false);
    await mouse("mouseMoved", { x: box.x - 40, y: box.y - 40 });
    await sleep(100);
    await snap("home");
    assert.equal(pixels.home, pixels.start, "Home draws the figure as it first was");
    await noErrors();
  } finally {
    await chrome.close();
    if (process.env.PLOT2D_PIXELS) writeFileSync(process.env.PLOT2D_PIXELS, `${JSON.stringify(pixels, null, 2)}\n`);
  }
});
