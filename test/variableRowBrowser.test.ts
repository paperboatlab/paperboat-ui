import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// An open variable row folds on a click anywhere else, and keeps what was typed in it. The list of a Select in the row
// floats out of it (a portal): a pick there, with the mouse or the keys, is taken and leaves the row open.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 60_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("variable-row", { width: 600, height: 600 });
  url = await page.bundle("test/variableRow.page.tsx");
});
after(() => page?.close());

const click = async (element: string) => {
  await page.click(...(await page.middle(element, 3000)));
  await page.settle();
};
const head = (n: number) => `document.querySelectorAll(".var-row-head")[${n}]`;
const TYPE = `document.querySelector('button.select[aria-label="Type"]')`;
const item = (name: string) =>
  `[...document.querySelectorAll(".select-menu .menu-item")].find((i) => i.textContent.trim() === "${name}")`;
/** Each row's name and type, and which rows are open. */
const rows = () =>
  page.ev<string[]>(
    `[...document.querySelectorAll(".var-row")].map((r) => r.querySelector("b").textContent + " " + r.querySelector("small").textContent + (r.classList.contains("open") ? " open" : ""))`,
  );

test("a type picked from the list in an open row is taken, and the row stays open", options, async () => {
  await page.navigate(url);
  await page.until(`!!${head(0)}`);
  await click(head(0));
  await click(TYPE);
  await click(item("boolean"));
  assert.deepEqual(await rows(), ["gain boolean open", "mode number"]);
  await page.ev(`${TYPE}.focus()`);
  await page.key("Enter");
  await page.settle();
  await page.ev(`${item("enum")}.focus()`);
  await page.key("Enter");
  await page.settle();
  assert.deepEqual(await rows(), ["gain enum open", "mode number"]);
});

test("a click elsewhere folds the open row, with what was typed kept", options, async () => {
  await page.navigate(url);
  await page.until(`!!${head(0)}`);
  await click(head(0));
  await page.ev(`document.querySelector(".var-row input").select()`);
  await page.send("Input.insertText", { text: "kp" });
  await click(`document.querySelector(".key")`);
  assert.deepEqual(await rows(), ["kp number", "mode number"]);
});
