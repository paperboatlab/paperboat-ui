// Plot2D in Chromium (plot2d.page.tsx): the legend, the tools and their keys, the hover readout, a pinned point, the
// A/B cursors, pan, wheel zoom and Home, as a user drives them. PLOT2D_PIXELS=<file> writes a hash of the canvas at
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

test("Plot2D: legend, tools, keys, hover, pin, cursors, pan, wheel zoom and Home", {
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

    // the title, the axis labels and the legend at the bottom right, one button an entry
    assert.deepEqual(await texts(".pb-plot2d-title"), ["A response"]);
    assert.ok((await texts(".pb-plot2d-xlabel")).includes("t [s]"));
    assert.deepEqual(await texts(".pb-plot2d-ylabel"), ["y"]);
    assert.deepEqual(await texts(".pb-plot2d-ylabel2"), ["r"]);
    assert.ok(await has(".pb-plot2d-legend.se.interactive"));
    assert.deepEqual(await texts(".pb-plot2d-legend-btn"), ["sin", "cos", "ramp", "level"]);
    assert.deepEqual(await ev("[...document.querySelectorAll('.pb-plot2d-tools button')].map((b) => b.className)"), [
      "pb-plot2d-btn on",
      "pb-plot2d-btn",
      "pb-plot2d-btn",
      "pb-plot2d-btn on",
      "pb-plot2d-btn",
    ]);
    assert.deepEqual(await texts(".pb-plot2d-readout"), ["?"]);

    // a legend entry hides its curve and shows it again
    await ev(`document.querySelectorAll(".pb-plot2d-legend-btn")[0].click()`);
    assert.ok(await has(".pb-plot2d-legend-btn.off"));
    await snap("sin hidden");
    assert.notEqual(pixels["sin hidden"], pixels.start);
    await ev(`document.querySelectorAll(".pb-plot2d-legend-btn")[3].click()`);
    await snap("sin and level hidden");
    assert.notEqual(pixels["sin and level hidden"], pixels["sin hidden"]);
    await ev(`document.querySelectorAll(".pb-plot2d-legend-btn")[0].click()`);
    await ev(`document.querySelectorAll(".pb-plot2d-legend-btn")[3].click()`);
    await snap("shown again");
    assert.equal(pixels["shown again"], pixels.start);

    // hover: the crosshair and the readout, x, y and the right axis's y2
    await mouse("mouseMoved", at(0.3, 0.4));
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
    assert.ok(await chrome.until(`document.querySelector(".pb-plot2d-readout").textContent.trim() === "?"`));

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
    assert.ok(await has(".pb-plot2d-btn.home-dirty"));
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
    assert.equal(await has(".pb-plot2d-btn.home-dirty"), false);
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
