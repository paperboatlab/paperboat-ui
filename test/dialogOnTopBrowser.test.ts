import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// A dialog that stays on top (Dialog's `onTop`): one that opens after it opens beneath, and the keys stay where they
// were. The Launcher's question about a hub's invitation was put into the page anew as the Hubs window opened, and lost
// the caret.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("dialog-on-top", { width: 900, height: 600 });
  // without it a headless page sends no focus events, which the dialog on top holds the keys by
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  url = await page.bundle("test/dialogOnTop.page.tsx");
});
after(() => page?.close());

const run = async (js: string) => {
  await page.ev(js);
  await page.settle();
};
const open = async () => {
  await page.navigate(url);
  await page.until("!!window.ask");
};
const key = async (k: string) => {
  await page.key(k);
  await page.settle();
};
const NAME = `document.querySelector('input[aria-label="Your name"]')`;
/** The windows that are open, and the one the keys are in. */
const windows = () =>
  page.ev<string[]>(`[...document.querySelectorAll("[role=dialog]")].map((d) => d.getAttribute("aria-label"))`);
const at = () =>
  page.ev<string>(`document.activeElement.closest("[role=dialog]")?.getAttribute("aria-label") ?? "the page"`);
/** The name's field as it is now: the element it was, the keys, what is in it, its caret, and drawn over all else. */
const field = () =>
  page.ev(`((f) => {
    const r = f.getBoundingClientRect();
    return { same: f === window.was, keys: f === document.activeElement, value: f.value,
      caret: [f.selectionStart, f.selectionEnd],
      seen: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === f };
  })(${NAME})`);
const AS_LEFT = { same: true, keys: true, value: "Tommy Lee", caret: [3, 5], seen: true };
/** Asks, types a name and puts the caret into it. */
const ask = async () => {
  await run("window.ask()");
  await run(`(() => { const f = ${NAME}; f.value = "Tommy Lee"; f.setSelectionRange(3, 5); window.was = f; })()`);
};

test("a window that opens after it opens beneath: the same field, what was typed and the caret", options, async () => {
  await open();
  await ask();
  await run("window.other(true)");
  assert.deepEqual(await windows(), ["Question", "Hubs"]);
  assert.deepEqual(await field(), AS_LEFT);
  for (let i = 0; i < 6; i++) {
    await key("Tab");
    assert.equal(await at(), "Question", "Tab goes round in the question");
  }
  await key("Escape");
  assert.deepEqual(await windows(), ["Hubs"], "Esc takes the question, not what is under it");
  assert.equal(await at(), "Hubs");
});

test("its own menu opens over it; a window under it that closes leaves it the keys", options, async () => {
  await open();
  await run("window.other(true)"); // the one under was there first, with the keys from the page
  await ask();
  await run("window.other(false)");
  assert.equal(await at(), "Question");
  await run("window.other(true)");
  await page.click(...(await page.middle(`document.querySelector('[aria-label="Role"]')`, 3000)));
  assert.ok(await page.until(`!!document.querySelector("[role=menu]")`, 40, 50), "the menu is open");
  await page.settle();
  assert.equal(await page.ev(`!!document.activeElement.closest("[role=menu]")`), true, "and takes the keys");
  await key("Escape");
  assert.deepEqual(await windows(), ["Question", "Hubs"]);
  assert.equal(await at(), "Question");
  await run("window.other(false)");
  assert.equal(await at(), "Question");
});

test("asked over a window, it gives the keys back to that window", options, async () => {
  await open();
  await run("window.other(true)");
  await run(`document.querySelector('input[aria-label="Hub name"]').focus()`);
  await ask();
  await key("Escape");
  assert.equal(await page.ev(`document.activeElement.getAttribute("aria-label")`), "Hub name");
});
