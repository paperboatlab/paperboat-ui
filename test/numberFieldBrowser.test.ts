import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// NumberField with `arrows` (demo/example.tsx's x, 0 to 20, beside the same field read-only).
let page: Chromium;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("number-field", { width: 1200, height: 900 });
  await page.navigate(await page.bundle("demo/example.tsx"));
  await page.until(`${FIELD}.length === 2`);
});
after(() => page?.close());

const FIELD = `document.querySelectorAll('input[aria-label="x"]')`;
const value = (n = 0) => page.ev<string>(`${FIELD}[${n}].value`);
const arrow = (name: string, n = 0) =>
  `${FIELD}[${n}].closest(".number-arrows").querySelector('button[aria-label="${name}"]')`;
const press = async (key: string) => {
  await page.key(key);
  await sleep(50);
};
const type = async (words: string) => {
  await page.ev(`${FIELD}[0].select()`);
  await page.send("Input.insertText", { text: words });
  await sleep(50);
};

test("the arrows and the arrow keys step the number, within its bounds", options, async () => {
  assert.equal(await value(), "12");
  await page.ev(`${FIELD}[0].focus()`);
  await press("ArrowUp");
  assert.equal(await value(), "13");
  await press("ArrowDown");
  await press("ArrowDown");
  assert.equal(await value(), "11");
  await page.ev(`${arrow("Up")}.click()`);
  await sleep(50);
  assert.equal(await value(), "12");

  // typed: taken within the bounds only, and a step goes from the value, not from what is typed
  await type("19");
  await press("ArrowUp");
  await press("ArrowUp");
  assert.equal(await value(), "20");
  assert.equal(await page.ev(`${arrow("Up")}.disabled`), true);
  await type("30");
  await press("ArrowDown");
  assert.equal(await value(), "19");

  // read-only: neither
  assert.equal(await page.ev(`${arrow("Up", 1)}.disabled`), true);
  assert.equal(await page.ev(`${arrow("Down", 1)}.disabled`), true);
});
