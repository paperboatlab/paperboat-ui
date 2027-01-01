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

const gapBetween = (a: string, b: string) =>
  page.ev<{
    rowGap: number;
    headGap: number;
    openShadow: string;
    hitsInGap: string[];
    hitInsideFirst: string | null;
    hitInsideSecond: string | null;
    r1Bottom: number;
    r2Top: number;
    cx: number;
  }>(`(() => {
    const r1 = ${a}.closest(".var-row");
    const r2 = ${b}.closest(".var-row");
    const b1 = r1.getBoundingClientRect();
    const b2 = r2.getBoundingClientRect();
    const h1 = ${a}.getBoundingClientRect();
    const h2 = ${b}.getBoundingClientRect();
    const cx = b1.x + b1.width / 2;
    const owner = (y) => document.elementFromPoint(cx, y)?.closest(".var-row")?.querySelector(".var-row-name b")?.textContent ?? null;
    const hitsInGap = [];
    for (let y = Math.ceil(b1.bottom); y < Math.floor(b2.top); y++) hitsInGap.push(owner(y));
    const open = document.querySelector(".var-row.open");
    return {
      rowGap: Number((b2.top - b1.bottom).toFixed(2)),
      headGap: Number((h2.top - h1.bottom).toFixed(2)),
      openShadow: open ? getComputedStyle(open).boxShadow : "none",
      hitsInGap,
      hitInsideFirst: owner(b1.bottom - 1),
      hitInsideSecond: owner(b2.top + 1),
      r1Bottom: b1.bottom,
      r2Top: b2.top,
      cx,
    };
  })()`);

test("adjacent variable cards keep a positive gap with no overlapping border or click target", options, async () => {
  await page.navigate(url);
  await page.until("window.state");

  // Collapsed above collapsed
  const collapsed = await gapBetween(head("kp"), head("ki"));
  assert.ok(collapsed.rowGap >= 4, `collapsed row gap should be >= 4px, got ${collapsed.rowGap}`);
  assert.ok(collapsed.headGap >= 4, `collapsed head gap should be >= 4px, got ${collapsed.headGap}`);
  assert.ok(collapsed.hitsInGap.length >= 3, `expected testable gap pixels, got ${collapsed.hitsInGap.length}`);
  assert.ok(
    collapsed.hitsInGap.every((h) => h === null),
    `gap pixels must not hit either card: ${JSON.stringify(collapsed.hitsInGap)}`,
  );
  assert.equal(collapsed.hitInsideFirst, "kp", "just inside first card's bottom edge hits kp");
  assert.equal(collapsed.hitInsideSecond, "ki", "just inside second card's top edge hits ki");

  // Open above collapsed: inset ring stays inside box, gap stays clear, clicking gap does not open neighbor
  await press(head("kp"));
  await is({ open: "kp" }, "kp opens");
  const openAbove = await gapBetween(head("kp"), head("ki"));
  assert.ok(openAbove.rowGap >= 4, `open-above row gap should be >= 4px, got ${openAbove.rowGap}`);
  assert.ok(openAbove.openShadow.includes("inset"), `open row shadow must be inset, got ${openAbove.openShadow}`);
  assert.ok(
    openAbove.hitsInGap.every((h) => h === null),
    `open-above gap pixels must not hit either card: ${JSON.stringify(openAbove.hitsInGap)}`,
  );
  assert.equal(openAbove.hitInsideFirst, "kp", "just inside open card's bottom edge hits kp");
  assert.equal(openAbove.hitInsideSecond, "ki", "just inside next card's top edge hits ki");
  await page.click(openAbove.cx, (openAbove.r1Bottom + openAbove.r2Top) / 2);
  await page.settle(200);
  assert.notEqual((await state()).open, "ki", "clicking the gap must not open ki");

  // Collapsed above open: gap stays clear and inset shadow stays inside open card
  await press(head("ki"));
  await is({ open: "ki" }, "ki opens");
  const openBelow = await gapBetween(head("kp"), head("ki"));
  assert.ok(openBelow.rowGap >= 4, `open-below row gap should be >= 4px, got ${openBelow.rowGap}`);
  assert.ok(openBelow.openShadow.includes("inset"), `open row shadow must be inset, got ${openBelow.openShadow}`);
  assert.ok(
    openBelow.hitsInGap.every((h) => h === null),
    `open-below gap pixels must not hit either card: ${JSON.stringify(openBelow.hitsInGap)}`,
  );
  assert.equal(openBelow.hitInsideFirst, "kp");
  assert.equal(openBelow.hitInsideSecond, "ki");

  // Flex column must not squish variable rows vertically in a constrained scroll container
  const heightCheck = await page.ev<{ rowHeight: number; scrollHeight: number }>(`(() => {
    const list = document.querySelector(".var-list");
    list.style.height = "50px";
    const row = document.querySelector(".var-row");
    return { rowHeight: row.getBoundingClientRect().height, scrollHeight: list.scrollHeight };
  })()`);
  assert.ok(heightCheck.rowHeight >= 30, `row must not squish in scrollable list, got ${heightCheck.rowHeight}`);
  assert.ok(heightCheck.scrollHeight > 50, "constrained list should scroll instead of squishing rows");
});
