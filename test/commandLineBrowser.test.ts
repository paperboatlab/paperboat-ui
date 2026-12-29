import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// A command for a terminal (CommandLine): it shows whole, a click selects all of it, and Copy copies it.
// COMMAND_SHOTS=<dir> saves pictures.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 60_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("command", { width: 500, height: 600 });
  url = await page.bundle("test/commandLine.page.tsx");
});
after(() => page?.close());

const COMMAND = "paperboat pack stations/furuta-rig --note 'two  spaces' --output dist/furuta-rig-0.1.0.pst";

test("a long command shows whole, a click selects it, and Copy copies it", options, async () => {
  await page.navigate(url);
  assert.ok(await page.until("!!document.querySelector('.pb-command code')"));
  await page.settle();
  page.save("COMMAND_SHOTS", "command", await page.shot());
  const lines = await page.ev<
    [number, number, boolean][]
  >(`[...document.querySelectorAll(".pb-command code")].map((c) =>
    [c.getClientRects().length, Math.round(c.getBoundingClientRect().height), c.scrollWidth <= c.clientWidth])`);
  for (const [, height, whole] of lines) {
    assert.ok(whole, "nothing of it is cut off");
    assert.ok(height > 30, "it wraps onto more lines");
  }
  assert.equal(await page.ev("document.querySelectorAll('.pb-command .key').length"), 1, "no Copy where it has none");

  await page.click(...(await page.middle("document.querySelectorAll('.pb-command code')[1]")));
  assert.equal(await page.ev("String(getSelection())"), COMMAND);

  await page.ev("void (navigator.clipboard.writeText = async (t) => void (window.copied = t))");
  await page.click(...(await page.middle("document.querySelector('.pb-command .key')")));
  assert.ok(await page.until("document.querySelector('.pb-command .key').textContent === 'Copied'"));
  assert.equal(await page.ev("window.copied"), COMMAND);
  assert.ok(await page.until("document.querySelector('.pb-command .key').textContent === 'Copy'"));
});
