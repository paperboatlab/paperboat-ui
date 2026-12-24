// The Scope's ⋯, trigger and + tap menus in Chromium (scope.page.tsx, `?panel`): in a low panel that hides what is past
// its edge each menu is whole over it, or scrolls inside a low window; opened with the keyboard it takes the focus, and
// Esc gives it back. SCOPE_SHOTS=<dir> saves a screenshot of each. Skipped where no Chromium is installed.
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
const key = (text: string) =>
  `[...document.querySelectorAll(".scope-keys button")].find((b) => b.textContent.trim() === "${text}")`;
/** The entries of the open menu that can't be reached: scrolled to, something else is drawn there. */
const cut = () =>
  page.ev<string[]>(`(() => {
    const all = [...document.querySelectorAll(".scope-pop :is(button, input)")];
    if (!all.length) return ["no menu"];
    return all.filter((e) => {
      e.scrollIntoView({ block: "nearest" });
      const r = e.getBoundingClientRect();
      return !e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }).map((e) => e.textContent.trim() || e.type);
  })()`);

for (const height of [700, 400])
  test(`in a panel, in a window ${height} px high, every entry of the three menus is in reach`, options, async () => {
    for (const name of ["⋯", "trigger", "+ tap"]) {
      await load(height);
      await page.click(...(await page.middle(key(name))));
      await page.settle();
      await page.save("SCOPE_SHOTS", `${name.replace(/\W+/g, "") || "more"}-${height}`, await page.shot());
      assert.deepEqual(await cut(), [], name);
      const [top, bottom] = await page.ev<number[]>(
        `(({ top, bottom }) => [top, bottom])(document.querySelector(".scope-pop").getBoundingClientRect())`,
      );
      assert.ok(top >= 0 && bottom <= height, `${name}: ${top} to ${bottom}`);
    }
  });

test("from the keyboard the focus goes into the menu, and Esc gives it back", options, async () => {
  await load(700);
  const focused = () =>
    page.ev<string>("document.activeElement.textContent.trim() || document.activeElement.className");
  await page.ev(`${key("grid")}.focus()`);
  await page.key("Tab"); // Fit the graph
  await page.key("Tab");
  assert.equal(await focused(), "⋯");
  await page.key("Enter");
  await page.settle();
  assert.match(await focused(), /^Fit graph/);
  await page.key("Escape");
  await page.settle();
  assert.equal(await focused(), "⋯");
  assert.equal(await page.ev("!!document.querySelector('.scope-pop')"), false);
  // T on the Scope itself: its trigger's menu
  await page.ev(`document.querySelector(".scope").focus()`);
  await page.key("t");
  await page.settle();
  assert.equal(await focused(), "rising");
  await page.key("Escape");
  await page.settle();
  assert.equal(await page.ev(`document.activeElement === document.querySelector(".scope")`), true);
});
