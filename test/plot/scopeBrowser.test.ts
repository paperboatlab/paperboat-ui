// The Scope in Chromium (scope.page.tsx): lanes, its signals' keys, the cursors and their readout, grid, zoom, pan and
// Fit, the trigger, More and its exports, the views, Add signal, and Freeze on a live run, as a user drives them.
// SCOPE_PIXELS=<file> writes a hash of the canvas at each step, to compare two builds of the Scope pixel for pixel.
// Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "node:test";
import { MOD, NO_CHROMIUM, openChromium, SHIFT, shownKeys, sleep } from "../browser.ts";

test("Scope: signals, cursors, grid, zoom, pan, Fit, trigger, More, exports, views, Add signal and Freeze", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("scope", {
    width: 1000,
    height: 700,
    args: ["--allow-file-access-from-files"],
  });
  const { send, ev } = chrome;
  const pixels: Record<string, string> = {};
  try {
    await chrome.navigate(await chrome.bundle("test/plot/scope.page.tsx"));
    assert.ok(await chrome.until(`!!document.querySelector(".scope canvas")`), "the scope");
    await chrome.settle();
    const noErrors = async () => assert.deepEqual(await ev("window.errors"), []);
    const snap = async (name: string) => {
      await sleep(80);
      pixels[name] = await ev<string>("window.pixels()");
    };
    const texts = (sel: string) =>
      ev<string[]>(`[...document.querySelectorAll(${JSON.stringify(sel)})].map((e) => e.textContent.trim())`);
    const has = (sel: string) => ev<boolean>(`!!document.querySelector(${JSON.stringify(sel)})`);
    const settings = () => ev<Record<string, unknown>>("window.settings");
    const clickText = (sel: string, text: string) =>
      ev(
        `[...document.querySelectorAll(${JSON.stringify(sel)})].find((b) => b.textContent.trim().startsWith(${JSON.stringify(text)})).click()`,
      );
    const click = (sel: string) => ev(`document.querySelector(${JSON.stringify(sel)}).click()`);
    const more = () => click(".pb-plot-morekey");
    const item = (text: string) => clickText(".pb-plot-pop .menu-item", text);
    const signal = (name: string) => click(`.pb-plothead .pb-plot-signal[aria-label="${name}"]`);
    const state = () => texts(".pb-plot-state");
    const view = (name: string) => clickText('.pb-plotbar [aria-label="View"] [role="radio"]', name);
    const press = async (k: string, mods = 0) => {
      await ev(`document.querySelector(".scope").focus()`);
      await chrome.key(k, mods);
      await sleep(60);
    };
    const box = await ev<{ x: number; y: number; w: number; h: number }>(
      `(() => { const r = document.querySelector(".scope .u-over").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
    );
    const at = (fx: number, fy: number) => ({ x: box.x + box.w * fx, y: box.y + box.h * fy });
    const mouse = (type: string, p: { x: number; y: number }, extra: object = {}) =>
      send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, ...extra });

    // a finished result: two units in two lanes (so no single y unit in the corner), a key for every channel
    await noErrors();
    await snap("start");
    assert.deepEqual(await state(), ["Result"]);
    assert.deepEqual(await texts(".pb-plothead .pb-plot-signame"), ["u", "y", "i"]);
    assert.equal(await has(".scope-legend"), false, "the keys are the legend");
    assert.equal(await has(".scope-unit.y"), false, "lanes write their units themselves");
    assert.deepEqual(await texts(".scope-unit.x"), ["s"]);

    // a signal's key hides its channel (the Board keeps the list), and shows it again
    await signal("y");
    assert.deepEqual((await settings()).hidden, ["y"]);
    assert.ok(await has('.pb-plot-signal[aria-label="y"][aria-pressed="false"]'));
    await snap("y hidden");
    assert.notEqual(pixels["y hidden"], pixels.start);
    await signal("y");
    assert.deepEqual((await settings()).hidden, []);
    await snap("y shown");
    assert.equal(pixels["y shown"], pixels.start);

    // C: two cursors, their times and deltas, and a delta a channel; Copy cursor values from More
    await press("c");
    assert.ok(await has(".scope-readout"));
    const readout = await texts(".scope-readout > span");
    assert.match(readout[0], /^1 .* s$/);
    assert.match(readout[2], /^Δt /);
    assert.match(readout[3], /^1\/Δt .* Hz$/);
    assert.deepEqual(
      readout.slice(4).map((r) => r.split(" ")[0]),
      ["Δu", "Δy", "Δi"],
    );
    await snap("cursors");
    assert.ok(await has('.pb-plotbar [data-tip^="Measure"][aria-pressed="true"]'));
    await more();
    await item("Copy cursor values");
    assert.ok(await chrome.until("window.copied.length === 1"));
    assert.match(
      (await ev<string[]>("window.copied"))[0],
      /^t1 .* s\nt2 .* s\nΔt .* s\n1\/Δt .* Hz\nΔu .* V\nΔy .* V\nΔi .* A$/,
    );
    assert.equal(await has(".pb-plot-pop"), false, "the menu closes");
    await press("c");
    assert.equal(await has(".scope-readout"), false);

    // G: the grid off (a setting), and on again; Z: the box zoom tool, and Esc back to pan
    await press("g");
    assert.equal((await settings()).grid, false);
    await snap("no grid");
    assert.notEqual(pixels["no grid"], pixels.start);
    await press("g");
    assert.equal((await settings()).grid, true);
    await press("z");
    assert.ok(await has(".scope-plot.tool-zoom"));
    await press("Escape");
    assert.equal(await has(".scope-plot.tool-zoom"), false);

    // Ctrl+wheel zooms time about the pointer; a drag pans; A fits the whole result again
    await mouse("mouseWheel", at(0.5, 0.5), { deltaX: 0, deltaY: -100, modifiers: 2 });
    await snap("zoomed");
    assert.notEqual(pixels.zoomed, pixels.start);
    await mouse("mousePressed", at(0.5, 0.5), { button: "left", clickCount: 1 });
    for (const f of [0.55, 0.6, 0.65]) await mouse("mouseMoved", at(f, 0.5), { buttons: 1 });
    await mouse("mouseReleased", at(0.65, 0.5), { button: "left", clickCount: 1 });
    await snap("panned");
    assert.notEqual(pixels.panned, pixels.zoomed);
    await press("a");
    await snap("fit");
    assert.equal(pixels.fit, pixels.start);

    // T: the trigger; an edge sets it on the first channel at 0, and its chip stands in the bar; Off takes it away
    await press("t");
    assert.ok(await has('.pb-plot-pop[aria-label="Trigger"]'));
    await clickText('.pb-plot-pop [role="radio"]', "Falling");
    assert.deepEqual((await settings()).trigger, { source: "u", level: 0, edge: "falling" });
    assert.deepEqual(await texts(".pb-plot-trigger"), ["Trigger: Falling"]);
    await snap("trigger");
    await clickText('.pb-plot-pop [role="radio"]', "Off");
    assert.equal((await settings()).trigger, undefined);
    assert.equal(await has(".pb-plot-pop"), false);
    assert.equal(await has(".pb-plot-trigger"), false);
    await chrome.settle(); // the whole run again, drawn on the next frame

    // Last 10 s: its choices, and under them any number of seconds; More has no second row for them
    await click(".pb-plot-span");
    assert.ok(await has('.pb-plot-pop[aria-label="Time shown"]'));
    assert.deepEqual(await texts(".pb-plot-pop .menu-item"), ["Last 2 s", "Last 5 s", "Last 10 s", "Whole run"]);
    await item("Last 5 s");
    assert.deepEqual([(await settings()).window, (await settings()).timeSpanMode], [5, "tracking"]);
    await click(".pb-plot-span");
    await ev(`(() => { const i = document.querySelector(".pb-plot-pop input"); i.focus(); i.select(); })()`);
    await send("Input.insertText", { text: "3" });
    await chrome.key("Enter");
    await chrome.settle();
    assert.deepEqual([(await settings()).window, (await settings()).timeSpanMode], [3, "tracking"]);
    assert.equal(await has(".pb-plot-pop"), false, "Enter closes it");
    await click(".pb-plot-span");
    await item("Whole run");
    assert.deepEqual([(await settings()).window, (await settings()).timeSpanMode], [undefined, "squishing"]);
    await chrome.settle();
    await more();
    assert.equal(
      await ev(`[...document.querySelectorAll(".pb-plot-row > span")].some((s) => s.textContent === "Time shown")`),
      false,
    );
    await more();

    // More › Export: the plot's (Results format stage 11), with the app's Save results… in place of its Results items
    await more();
    assert.deepEqual((await texts(".pb-plot-pop .menu-item > span:first-child")).slice(-8), [
      "Save results…",
      "CSV, visible range",
      "CSV, all",
      "MAT…",
      "Picture, PNG",
      "Picture, SVG",
      "Copy picture",
      "Copy cursor values",
    ]);
    assert.deepEqual(await texts(".pb-plot-pop .menu-item kbd"), [shownKeys("Ctrl Alt S"), shownKeys("Ctrl Shift C")]);
    await item("Save results…");
    assert.equal(await has(".pb-plot-pop"), false, "the menu closes");
    const saved = await ev<([number, number] | null)[]>("window.saved");
    assert.equal(saved.length, 1);
    assert.ok(saved[0] && saved[0][0] <= 0.001 && saved[0][1] >= 9.99, `the time shown (${JSON.stringify(saved)})`);

    // CSV of the whole run and a PNG, each named for the scope
    await more();
    await item("CSV, all");
    await more();
    await item("Picture, PNG");
    assert.ok(await chrome.until("window.downloads.length === 2 && window.downloads[0].text !== undefined"));
    const downloads = await ev<{ name: string; text?: string }[]>("window.downloads");
    assert.deepEqual(
      downloads.map((d) => d.name),
      ["scope1.csv", "scope1.png"],
    );
    assert.equal(downloads[0].text!.split("\n").length > 400, true, "every sample");

    // Ctrl Shift C: the picture to the clipboard, the cursors left as they were. The PNG is made when the browser finds
    // the time, so the wait is for the write itself, which also fails here with its own reason
    await press("c", MOD | SHIFT);
    await ev("window.copying");
    assert.equal(await ev("window.pictures"), 1, "the picture copied");
    assert.equal(await has(".scope-readout"), false);

    // the views: Frequency (peaks in Hz, the x axis in Hz), X–Y (the first channel is x), and back to Time
    await view("Frequency");
    assert.equal((await settings()).mode, "fft");
    assert.deepEqual(await texts(".scope-unit.x"), ["Hz"]);
    assert.deepEqual(await texts(".pb-plothead .pb-plot-unit"), ["Hz", "Hz", "Hz"]);
    assert.equal(await has('.pb-plotbar [data-tip^="Measure"]'), false, "cursors are of use in time only");
    await snap("fft");
    await view("X–Y");
    assert.equal((await settings()).mode, "xy");
    assert.match((await texts(".pb-plot-fixed"))[0], /^x u/, "x–y's x is text, not a key");
    assert.equal(await has(".pb-plot-span"), false);
    await snap("xy");
    await view("Time");
    assert.equal((await settings()).mode, undefined);
    await snap("time again");
    assert.equal(pixels["time again"], pixels.start);

    // Add signal: the outputs, searched; a pick goes to the host
    await click(".pb-plot-add");
    assert.ok(await has('.pb-plot-pop[aria-label="Add a signal"]'));
    await ev(`(() => { const i = document.querySelector(".pb-plot-pop input"); i.focus(); })()`);
    await chrome.key("s");
    await chrome.key("u");
    assert.deepEqual(await texts(".pb-plot-taps .menu-item"), ["sum.y"]);
    await clickText(".pb-plot-taps .menu-item", "sum.y");
    assert.deepEqual(await ev("window.taps"), ["sum.y"]);

    // a live run: F freezes it and follows again
    await ev("window.live(true)");
    assert.ok(await chrome.until(`document.querySelector(".pb-plot-state").textContent === "Live"`));
    await press("f");
    assert.deepEqual(await state(), ["Frozen"]);
    assert.ok(await has('.pb-plotbar [data-tip^="Freeze"][aria-pressed="true"]'));
    await press("f");
    assert.deepEqual(await state(), ["Live"]);
    await noErrors();
  } finally {
    await chrome.close();
    if (process.env.SCOPE_PIXELS) writeFileSync(process.env.SCOPE_PIXELS, `${JSON.stringify(pixels, null, 2)}\n`);
  }
});

test("Scope: another run that comes in one go is drawn as it is, not the last one's curves", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const chrome = await openChromium("scopeRun", { width: 1000, height: 700 });
  const { ev } = chrome;
  try {
    await chrome.navigate(await chrome.bundle("test/plot/scope.page.tsx"));
    assert.ok(await chrome.until(`!!document.querySelector(".scope canvas")`), "the scope");
    const shown = async (end: number, f: number, fresh = false) => {
      await ev(`window.run(${end}, ${f}, ${fresh})`);
      await chrome.settle();
      await sleep(200);
      return ev<string>("window.pixels()");
    };
    const first = await shown(10, 2);
    // as many samples between the same first and last time
    const same = await shown(10, 3);
    assert.notEqual(same, first);
    assert.equal(same, await shown(10, 3, true), "as a new Scope draws that run");
    // a longer run, its first ten seconds other than the last one's
    const longer = await shown(20, 5);
    assert.equal(longer, await shown(20, 5, true), "as a new Scope draws that run");
    assert.deepEqual(await ev("window.errors"), []);
  } finally {
    await chrome.close();
  }
});
