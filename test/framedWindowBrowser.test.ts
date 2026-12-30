// A finder or a workbench with slots (dialogs/windowSlots.tsx, demo/windows.tsx) is laid out as the apps are: the window
// is the frame, its key stands in its bar, the corners are concentric, and it is as high as what is in it. In a browser;
// skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { windowFaults } from "../src/window-rules.js";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 240_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("framedWindow", { width: 1100, height: 760 });
  url = await page.bundle("demo/windows.tsx");
});
after(() => page?.close());

const open = async (width = 1100, height = 760) => {
  await page.resize(width, height, 1);
  await page.navigate(url);
  assert.ok(await page.until("!!window.at"));
};
const show = async (name: string) => {
  await page.ev(`window.at.show(${JSON.stringify(name)})`);
  assert.ok(await page.until('!!document.querySelector(".dialog.frame")'), `${name} opens as the frame`);
  await sleep(150);
  await page.settle();
};
const box = (selector: string) =>
  page.ev<{ x: number; y: number; width: number; height: number; right: number; bottom: number }>(
    `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom }; })()`,
  );
const focused = () =>
  page.ev<string>(
    `(() => { const f = document.activeElement; return f.getAttribute("aria-label") || f.firstChild?.textContent || f.tagName; })()`,
  );

test("its key stands in the bar before the ×, with no foot, and its corners are concentric", options, async () => {
  await open();
  await show("restore");
  assert.deepEqual(
    await page.ev(`[...document.querySelectorAll(".dialog-head button")].map((b) => b.ariaLabel || b.textContent)`),
    ["Restore this version", "Close"],
  );
  assert.equal(await page.ev(`!!document.querySelector(".dialog-actions")`), false);
  assert.equal(
    await page.ev(`document.querySelector(".pb-win-list .pb-win-note").textContent`),
    "The current version is kept; you can come back to it.",
  );
  assert.equal(await focused(), "Restore this version");
  assert.deepEqual(
    await page.ev(
      `[".dialog", ".pb-win-work", ".pb-win-work > .panel"].map((s) => getComputedStyle(document.querySelector(s)).borderTopRightRadius)`,
    ),
    ["23px", "16px", "10px"],
  );
  const [win, bay, card, head] = [
    await box(".dialog"),
    await box(".pb-win-work"),
    await box(".pb-win-work > .panel"),
    await box(".dialog-head"),
  ];
  // 1 px of edge and the frame's 7, then the bay's edge and its 5
  assert.deepEqual([win.right - bay.right, win.bottom - bay.bottom], [8, 8]);
  assert.deepEqual([bay.right - card.right, bay.bottom - card.bottom], [6, 6]);
  assert.equal(head.height, 42);
});

test("a finder is as high as what is in it, and keeps that height while it is searched", options, async () => {
  await open();
  await show("library");
  const at = (await box(".dialog")).height;
  assert.ok(at > 150 && at < 500, `${at} px for ten blocks`);
  await page.ev(`document.querySelector('input[aria-label="Search blocks"]').focus()`);
  for (const k of "gain") await page.key(k);
  await page.settle();
  assert.equal(await page.ev(`document.querySelectorAll(".cards button").length`), 1);
  assert.equal((await box(".dialog")).height, at);
});

test("what arrives after it opened still makes it higher", options, async () => {
  await open();
  await page.ev(`window.at.show("slow")`);
  assert.ok(await page.until('!!document.querySelector(".dialog.frame")'));
  const empty = (await box(".dialog")).height;
  assert.ok(await page.until('document.querySelectorAll(".cards button").length === 10'));
  await page.settle();
  assert.ok((await box(".dialog")).height > empty);
});

test("a long list takes the room there is and scrolls by itself", options, async () => {
  await open();
  await show("long");
  assert.equal((await box(".dialog")).height, 760 - 64);
  assert.ok(
    await page.ev(
      `(() => { const s = document.querySelector(".pb-win-scroll"); return s.scrollHeight > s.clientHeight; })()`,
    ),
  );
  assert.deepEqual(await page.ev(`(${windowFaults})()`), []);
});

test("where only a quiet key stands in the bar, the window opens on its ×", options, async () => {
  await open();
  await show("values");
  assert.equal(await focused(), "Close");
});

test("a workbench takes the app's window, its side at the right", options, async () => {
  await open();
  await show("picture");
  const [win, bay, side] = [await box(".dialog"), await box(".pb-win-work"), await box(".pb-win-side")];
  assert.ok(win.height > 600 && win.width > 1000, `${win.width} × ${win.height}`);
  assert.ok(side.x >= bay.right && side.width === 180);
});

test(
  "a sheet is one card of rows: the fields in one column and of one width, nothing of a hint cut",
  options,
  async () => {
    await open();
    await show("sheet");
    // as an app does that gives its fields a width of its own
    await page.ev(
      `document.head.appendChild(document.createElement("style")).textContent = ".dialog.dialog .set-row .well { width: 150px; flex: none; }"`,
    );
    const seen = await page.ev(`(() => {
    const rows = [...document.querySelectorAll(".dialog.frame .settings-section > .set-row")];
    const fields = rows.map((r) => r.querySelector(".sctl .well").getBoundingClientRect());
    const hints = [...document.querySelectorAll(".dialog.frame .set-row .sl small")];
    return {
      rows: rows.length,
      columns: new Set(fields.map((f) => Math.round(f.x))).size,
      widths: new Set(fields.map((f) => Math.round(f.width))).size,
      lowest: Math.round(Math.min(...rows.map((r) => r.getBoundingClientRect().height))),
      cut: hints.filter((h) => h.scrollWidth > h.clientWidth).length,
      dot: document.querySelector(".set-dot")?.getAttribute("title"),
      named: document.querySelector(".settings-section > h3").getBoundingClientRect().right <= fields[0].x,
    };
  })()`);
    assert.deepEqual(seen, {
      rows: 6,
      columns: 1,
      widths: 1,
      lowest: 32,
      cut: 0,
      dot: "The station's: max",
      named: true,
    });
    assert.equal(await page.ev(`!!document.querySelector(".dialog-actions")`), false);
  },
);

test("what each choice is for stands whole in the list that opens", options, async () => {
  await open();
  await show("sheet");
  await page.ev(`document.querySelector('.dialog button[aria-label="Solver"]').click()`);
  assert.ok(await page.until('!!document.querySelector(".select-menu .menu-meta")'));
  await page.settle();
  assert.deepEqual(
    await page.ev(
      `[...document.querySelectorAll(".select-menu .menu-meta")].map((m) => m.scrollWidth <= m.clientWidth)`,
    ),
    [true, true],
  );
});

for (const [say, width, height, scale] of [
  ["at a text size of 125 % in 960 by 600", 960, 600, 1.25],
  ["in a narrow window", 640, 640, 1],
] as const)
  test(`every one keeps its corners and keys, and nothing is cut, ${say}`, options, async () => {
    await open(width, height);
    await page.ev(`window.at.scale(${scale})`);
    const found: string[] = [];
    for (const name of await page.ev<string[]>("window.at.names")) {
      await show(name);
      for (const w of await page.ev<string[]>(`(${windowFaults})()`)) found.push(`${name}: ${w}`);
      if (width < 720 && (await page.ev<boolean>(`!!document.querySelector(".pb-win-list")`))) {
        const [list, bay] = [await box(".pb-win-list"), await box(".pb-win-work")];
        if (!(list.width > 500 && bay.y >= list.bottom)) found.push(`${name}: the list is not over the work`);
      }
    }
    assert.deepEqual(found, []);
  });
