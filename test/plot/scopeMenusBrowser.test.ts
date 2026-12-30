// What the Scope's bar opens in Chromium (scope.page.tsx, `?panel`): More, the trigger's settings, the time shown and
// Add signal. In a low panel that hides what is past its edge each is whole over it, or scrolls inside a low window;
// opened with the keyboard it takes the focus, and Esc gives it back. SCOPE_SHOTS=<dir> saves a screenshot of each.
// Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "../browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 60_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("scope-menus", { width: 1000, height: 700 });
  url = await page.bundle("test/plot/scope.page.tsx");
});
after(() => page?.close());

const load = async (height: number) => {
  await page.resize(1000, height);
  await page.navigate(`${url}?panel`);
  assert.ok(await page.until(`!!document.querySelector(".scope canvas")`), "the scope");
  await page.settle();
};
const key = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
const KEYS = { more: ".pb-plot-morekey", span: ".pb-plot-span", add: ".pb-plot-add" };
/** The entries of the open menu that can't be reached: scrolled to, something else is drawn there. */
const cut = () =>
  page.ev<string[]>(`(() => {
    const all = [...document.querySelectorAll(".pb-plot-pop :is(button, input)")];
    if (!all.length) return ["no menu"];
    return all.filter((e) => {
      e.scrollIntoView({ block: "nearest" });
      const r = e.getBoundingClientRect();
      return !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }).map((e) => e.textContent.trim() || e.type);
  })()`);

for (const height of [700, 400])
  test(
    `in a panel, in a window ${height} px high, every entry of what the bar opens is in reach`,
    options,
    async () => {
      for (const name of ["more", "trigger", "span", "add"] as const) {
        await load(height);
        if (name === "trigger") {
          await page.ev(`document.querySelector(".scope").focus()`);
          await page.key("t");
        } else await page.click(...(await page.middle(key(KEYS[name]))));
        await page.settle();
        await page.save("SCOPE_SHOTS", `${name}-${height}`, await page.shot());
        assert.deepEqual(await cut(), [], name);
        const [top, bottom] = await page.ev<number[]>(
          `(({ top, bottom }) => [top, bottom])(document.querySelector(".pb-plot-pop").getBoundingClientRect())`,
        );
        assert.ok(top >= 0 && bottom <= height, `${name}: ${top} to ${bottom}`);
      }
    },
  );

test("from the keyboard the focus goes into the menu, and Esc gives it back", options, async () => {
  await load(700);
  const focused = () =>
    page.ev<string>("document.activeElement.textContent.trim() || document.activeElement.className");
  const inPopover = () => page.ev<boolean>("!!document.activeElement.closest('.pb-plot-pop')");
  await page.ev(`${key('.pb-plotbar [data-tip^="Measure"]')}.focus()`);
  await page.key("Tab");
  assert.equal(await focused(), "More");
  await page.key("Enter");
  await page.settle();
  assert.equal(await inPopover(), true, await focused());
  await page.key("Escape");
  await page.settle();
  assert.equal(await focused(), "More");
  assert.equal(await page.ev("!!document.querySelector('.pb-plot-pop')"), false);
  // T on the Scope itself: its trigger's settings
  await page.ev(`document.querySelector(".scope").focus()`);
  await page.key("t");
  await page.settle();
  assert.equal(await inPopover(), true, await focused());
  assert.equal(await focused(), "Off");
  await page.key("Escape");
  await page.settle();
  assert.equal(await page.ev(`document.activeElement === document.querySelector(".scope")`), true);
});
