// An open variable row under the real mouse (variableRow.page.tsx): what floats over the page is used with the row open
// (a field's list, a menu, a toast, a window read beside the work), a click elsewhere folds it, and one on another row's
// head opens that one. Real presses, not element.click(): a script's click runs every listener before React draws, so
// the row folding under a menu (and taking it away before it gets the click) would never show.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("variableRow", { width: 900, height: 640 });
  url = await page.bundle("test/variableRow.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
});
after(() => page?.close());

type State = { open: string | null; unit: string; ran: number };
const state = () => page.ev<State>("window.state");
const press = async (element: string) => page.click(...(await page.middle(element)));
const one = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
const head = (name: string) =>
  `[...document.querySelectorAll(".var-row-head")].find((b) => b.querySelector("b").textContent === "${name}")`;
const item = (label: string) =>
  `[...document.querySelectorAll(".menu-item")].find((b) => b.textContent.includes("${label}"))`;
/** What a press led to, once React has drawn it: the state the page then holds. */
async function is(want: Partial<State>, why: string) {
  const has = `Object.entries(${JSON.stringify(want)}).every(([k, v]) => window.state[k] === v)`;
  await page.until(has);
  const got = await state();
  assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, got[k as keyof State]])), want, why);
}

test("an open row's menus are used with the mouse and Enter; only a press elsewhere folds it", options, async () => {
  await page.navigate(url);
  await page.until("window.state");
  await press(head("kp"));
  await is({ open: "kp" }, "the head opens it");

  await press(one('[aria-label="Unit"]'));
  await press(item("pound-force"));
  await is({ open: "kp", unit: "lbf" }, "a choice picked by the mouse");

  await press(one('[aria-label="Unit"]'));
  await page.until('document.activeElement?.textContent.includes("pound-force")');
  await page.key("ArrowUp");
  await page.key("Enter");
  await is({ open: "kp", unit: "N" }, "a choice picked with Enter");

  await press(one(".var-row-body [aria-haspopup='menu']:not(.select)"));
  await press(item("Reset"));
  await is({ open: "kp", ran: 1 }, "an entry of a menu that is no Select's");

  await page.ev('window.show({ id: 1, title: "Saved", state: "done" })');
  await press(one(".toast-text"));
  await is({ open: "kp" }, "a press on a toast");
  await press(one("#beside"));
  await is({ open: "kp" }, "a press in a window beside the work");

  await press(one("#elsewhere"));
  await is({ open: null }, "a press elsewhere folds it");

  await press(head("kp"));
  await is({ open: "kp" }, "opened again");
  await press(head("ki"));
  await is({ open: "ki" }, "another row's head opens that one");
  await press(head("kp"));
  await is({ open: "kp" }, "and back");
});
