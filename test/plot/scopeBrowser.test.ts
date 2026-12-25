// The Scope in Chromium (scope.page.tsx): lanes, the legend, the cursors and their readout, grid, zoom, pan and Fit,
// the trigger, the menus and their exports, the modes, a tap, and freeze on a live run, as a user drives them.
// SCOPE_PIXELS=<file> writes a hash of the canvas at each step, to compare two builds of the Scope pixel for pixel.
// Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "node:test";
import { MOD, NO_CHROMIUM, openChromium, SHIFT, shownKeys, sleep } from "../browser.ts";

test("Scope: legend, cursors, grid, zoom, pan, Fit, trigger, menus, exports, modes, tap and freeze", {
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

    // a finished result: two units in two lanes (so no single y unit in the corner), every channel in the legend
    await noErrors();
    await snap("start");
    assert.deepEqual(await texts(".scope-status"), ["result"]);
    assert.deepEqual(
      (await texts(".scope-legend .scope-entry")).map((e) => e.split(" ")[0]),
      ["u", "y", "i"],
    );
    assert.equal(await has(".scope-unit.y"), false, "lanes write their units themselves");
    assert.deepEqual(await texts(".scope-unit.x"), ["s"]);

    // a legend entry hides its channel (the Board keeps the list), and shows it again
    await clickText(".scope-legend .scope-entry", "y");
    assert.deepEqual((await settings()).hidden, ["y"]);
    assert.ok(await has(".scope-entry.off"));
    await snap("y hidden");
    assert.notEqual(pixels["y hidden"], pixels.start);
    await clickText(".scope-legend .scope-entry", "y");
    assert.deepEqual((await settings()).hidden, []);
    await snap("y shown");
    assert.equal(pixels["y shown"], pixels.start);

    // C: two cursors, their times and deltas, and a delta a channel; Copy cursor values from ⋯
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
    await clickText(".scope-keys button", "⋯");
    await clickText(".scope-pop .opt", "Copy cursor values");
    assert.ok(await chrome.until("window.copied.length === 1"));
    assert.match(
      (await ev<string[]>("window.copied"))[0],
      /^t1 .* s\nt2 .* s\nΔt .* s\n1\/Δt .* Hz\nΔu .* V\nΔy .* V\nΔi .* A$/,
    );
    assert.equal(await has(".scope-pop"), false, "the menu closes");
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

    // T: the trigger; an edge sets it on the first channel at 0; No trigger takes it off
    await press("t");
    assert.ok(await has('.scope-pop[aria-label="Trigger"]'));
    await clickText(".scope-pop .opt", "falling");
    assert.deepEqual((await settings()).trigger, { source: "u", level: 0, edge: "falling" });
    await snap("trigger");
    await clickText(".scope-pop .opt", "No trigger");
    assert.equal((await settings()).trigger, undefined);
    assert.equal(await has(".scope-pop"), false);
    await chrome.settle(); // the whole run again, drawn on the next frame

    // ⋯ › Export: the plot's (Results format stage 11), with the app's Save results… in place of its Results items
    await clickText(".scope-keys button", "⋯");
    assert.deepEqual((await texts(".scope-pop .opt")).slice(-8), [
      `Save results… ${shownKeys("Ctrl Alt S")}`,
      "CSV, visible range",
      "CSV, all",
      "MAT…",
      "Picture, PNG",
      "Picture, SVG",
      `Copy picture ${shownKeys("Ctrl Shift C")}`,
      "Copy cursor values",
    ]);
    await clickText(".scope-pop .opt", "Save results…");
    assert.equal(await has(".scope-pop"), false, "the menu closes");
    const saved = await ev<([number, number] | null)[]>("window.saved");
    assert.equal(saved.length, 1);
    assert.ok(saved[0] && saved[0][0] <= 0.001 && saved[0][1] >= 9.99, `the time shown (${JSON.stringify(saved)})`);

    // CSV of the whole run and a PNG, each named for the scope
    await clickText(".scope-keys button", "⋯");
    await clickText(".scope-pop .opt", "CSV, all");
    await clickText(".scope-keys button", "⋯");
    await clickText(".scope-pop .opt", "Picture, PNG");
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

    // the modes: fft (peaks in Hz, the x axis in Hz), xy (the first channel is x), and back to time
    await clickText(".scope-modes button", "fft");
    assert.equal((await settings()).mode, "fft");
    assert.deepEqual(await texts(".scope-unit.x"), ["Hz"]);
    assert.ok((await texts(".scope-legend .scope-entry i")).every((u) => u === "Hz"));
    await snap("fft");
    await clickText(".scope-modes button", "xy");
    assert.equal((await settings()).mode, "xy");
    assert.match((await texts(".scope-legend .scope-entry"))[0], /^x u /);
    await snap("xy");
    await clickText(".scope-modes button", "time");
    assert.equal((await settings()).mode, undefined);
    await snap("time again");
    assert.equal(pixels["time again"], pixels.start);

    // + tap: the outputs, searched; a pick goes to the host
    await clickText(".scope-keys button", "+ tap");
    assert.ok(await has('.scope-pop[aria-label="Tap an output"]'));
    await ev(`(() => { const i = document.querySelector(".scope-pop input"); i.focus(); })()`);
    await chrome.key("s");
    await chrome.key("u");
    assert.deepEqual(await texts(".scope-taps .opt"), ["sum.y"]);
    await clickText(".scope-taps .opt", "sum.y");
    assert.deepEqual(await ev("window.taps"), ["sum.y"]);

    // a live run: F freezes it and follows again
    await ev("window.live(true)");
    assert.ok(await chrome.until(`document.querySelector(".scope-status").textContent === "live"`));
    await press("f");
    assert.deepEqual(await texts(".scope-status"), ["frozen"]);
    await press("f");
    assert.deepEqual(await texts(".scope-status"), ["live"]);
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
