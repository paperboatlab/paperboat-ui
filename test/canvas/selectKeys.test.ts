// The kit Select on a canvas, in Chromium (selectKeys.page.tsx): a block's enum param keeps its keys. ↑/↓/←/→ on it,
// closed or open, never move the block (React Flow's arrows); Delete, Backspace and R on its well never reach the
// canvas hotkeys (delete, rotate). Its menu floats on the page: not clipped or zoomed by the canvas, not under the
// block below, opened at the choice (opt35 of 40). Letters pick by name, Tab leaves the open menu, and the choice is
// in the well's description. At interface scale (75, 100, 125 %) the menu hangs under its well, and in a short
// window it stays inside, scrolling. Skipped where no Chromium is installed (CHROME names one).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a param Select on the canvas keeps its keys, and its menu floats over the canvas at 100 %", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("select-keys", { width: 1000, height: 700 });
  const { send, ev } = chrome;
  try {
    const url = await chrome.bundle("test/canvas/selectKeys.page.tsx");
    const until = async (what: string, expression: string) =>
      assert.ok(await chrome.until(`!!(${expression})`), `waited for ${what}`);
    const press = async (key: string) => {
      await chrome.key(key);
      await sleep(60);
    };
    const click = async (expression: string) => {
      const [x, y] = await chrome.middle(expression);
      for (const type of ["mousePressed", "mouseReleased"])
        await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
      await sleep(100);
    };
    const well = `document.querySelector('button.select[aria-label="mode"]')`;
    const at = () => ev<string>(`JSON.stringify(window.nodes.find((n) => n.id === "a").position)`);
    const menu = `document.querySelector(".select-float")`;
    const open = async () => {
      await click(well);
      await until("the menu", menu);
      await sleep(100);
    };
    /** Each item's height, and whether the checked one shows inside the menu. */
    const look = () =>
      ev<{ item: number; checkedShown: boolean; onBody: boolean; top: string; bottom: number }>(`(() => {
      const m = document.querySelector(".select-menu"), c = m.querySelector('[aria-checked="true"]'), r = m.getBoundingClientRect(), k = c.getBoundingClientRect();
      const b = k;  // the checked item: in view, over the block below
      return { item: b.height, checkedShown: k.top >= r.top - 1 && k.bottom <= r.bottom + 1, onBody: ${menu}.parentElement === document.body,
        top: document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest(".select-float") ? "menu" : "something else", bottom: r.bottom };
    })()`);

    await chrome.navigate(`${url}?zoom=1`);
    await until("the block's param", well);
    await click(`document.querySelector(".grip")`); // the block selected: React Flow moves a selected block on arrows
    await until("the block selected", `document.querySelector('.react-flow__node[data-id="a"].selected')`);
    const start = await at();

    // the well, closed: arrows are its own, and Delete, Backspace and R don't reach the canvas
    await ev(`${well}.focus()`);
    for (const k of ["ArrowLeft", "ArrowRight", "Delete", "Backspace", "r"]) await press(k);
    assert.equal(await at(), start, "keys on the closed well move the block");
    assert.deepEqual(
      await ev(`[window.log.deleted, window.log.rotated]`),
      [0, 0],
      "keys on the closed well reach the canvas",
    );

    // open with ↓, then ↓ ↓ in the menu: the menu moves, the block doesn't
    await press("ArrowDown");
    await until("the menu", menu);
    await sleep(100);
    for (const k of ["ArrowDown", "ArrowDown", "ArrowUp"]) await press(k);
    assert.equal(await at(), start, "arrows in the open menu move the block");
    const z1 = await look();
    assert.ok(z1.onBody, "the menu floats on the page, out of the canvas");
    assert.ok(z1.checkedShown, "a long list opens at the choice, not at its top");
    assert.equal(z1.top, "menu", "the menu is over the block below it");
    // Esc closes only the menu; the next Delete is still the well's
    await press("Escape");
    await until("the menu closed", `!${menu}`);
    assert.equal(await ev<boolean>(`document.activeElement === ${well}`), true, "focus back on the well");
    await press("Delete");
    assert.equal(await ev<number>(`window.log.deleted`), 0, "Delete after the menu closed deletes the block");

    // letters pick by name, closed, as a native select's: "opt12" (after a pause: the R above was a letter too)
    await sleep(800);
    for (const k of ["o", "p", "t", "1", "2"]) await press(k);
    assert.equal(await ev<string>(`window.log.picked`), "opt12");
    assert.equal(
      await ev<string>(`document.getElementById(${well}.getAttribute("aria-describedby")).textContent`),
      "opt12",
      "the choice in the well's description",
    );
    // open, Tab: the menu closes and focus goes on past the well
    await open();
    await press("Tab");
    await until("the menu closed by Tab", `!${menu}`);
    assert.equal(
      await ev<boolean>(`document.activeElement === ${well} || !!document.activeElement?.closest(".menu")`),
      false,
      "Tab leaves the well behind",
    );

    // zoomed in 2×: the menu still at 100 %, and in the window
    await chrome.navigate(`${url}?zoom=2`);
    await until("the block's param", well);
    await open();
    const z2 = await look();
    assert.equal(z2.item, z1.item, "the menu's items are as tall at zoom 2 as at 1");
    assert.ok(z2.bottom <= 700, `the menu inside the window (${z2.bottom})`);

    // at interface scale (useScale: CSS zoom on <html>) the menu still hangs right under its well, at its left
    const page = (q: string) => chrome.navigate(`${url}?plain&${q}`);
    const place = () =>
      ev<{ gap: number; left: number; top: number; bottom: number; scrolls: boolean }>(`(() => {
      const w = ${well}.getBoundingClientRect(), m = document.querySelector(".select-menu"), r = m.getBoundingClientRect();
      return { gap: r.top - w.bottom, left: r.left - w.left, top: r.top, bottom: r.bottom, scrolls: m.scrollHeight > m.clientHeight };
    })()`);
    for (const scale of [0.75, 1, 1.25]) {
      await page(`y=100&scale=${scale}`);
      await until("the well", well);
      await open();
      const p = await place();
      assert.ok(p.gap > 0 && p.gap < 12, `${scale * 100} %: the menu ${p.gap} px under its well`);
      assert.ok(Math.abs(p.left) < 2, `${scale * 100} %: the menu ${p.left} px off its well's left`);
    }
    // a short window: the 40 choices don't fit above or below; the menu stays inside the window, and scrolls
    await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 300, deviceScaleFactor: 1, mobile: false });
    for (const y of [40, 140, 240]) {
      await page(`y=${y}`);
      await until("the well", well);
      await open();
      const p = await place();
      assert.ok(
        p.top >= 0 && p.bottom <= 300,
        `well at ${y} px: the menu from ${p.top} to ${p.bottom} px of a 300 px window`,
      );
      assert.ok(p.scrolls, `well at ${y} px: the menu scrolls`);
    }
  } finally {
    await chrome.close();
  }
});

test("what the app says of a choice is in its menu, and one that can't be picked stays unpicked", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("select-notes", { width: 1000, height: 700 });
  const { send, ev } = chrome;
  try {
    const url = await chrome.bundle("test/canvas/selectKeys.page.tsx");
    const until = async (what: string, expression: string) =>
      assert.ok(await chrome.until(`!!(${expression})`), `waited for ${what}`);
    const click = async (expression: string) => {
      const [x, y] = await chrome.middle(expression);
      for (const type of ["mousePressed", "mouseReleased"])
        await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
      await sleep(100);
    };
    const well = `document.querySelector('button.select[aria-label="mode"]')`;
    const item = (name: string) =>
      `[...document.querySelectorAll(".select-menu .menu-item")].find((i) => i.textContent.startsWith("${name}"))`;
    await chrome.navigate(`${url}?notes`);
    await until("the block's param", well);
    await click(well);
    await until("the menu", item("opt36"));
    await sleep(100);
    assert.equal(await ev(`${item("opt34")}.textContent`), "opt34on Motor");
    assert.equal(await ev(`${item("opt36")}.textContent`), "opt36the serial line");
    assert.equal(await ev(`${item("opt36")}.getAttribute("aria-disabled")`), "true");
    await ev(`${item("opt36")}.click()`);
    await sleep(100);
    assert.equal(await ev(`window.log.picked`), "opt35");
    await click(item("opt34"));
    assert.equal(await ev(`window.log.picked`), "opt34");
  } finally {
    await chrome.close();
  }
});
