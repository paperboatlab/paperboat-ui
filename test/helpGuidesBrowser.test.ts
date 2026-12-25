// Help lists the pages and headings of the app's guide after the app's own topics, and a chosen one opens in the docs
// window at its heading. A site that doesn't answer is not mentioned. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium } from "./browser.ts";

test("a heading of the app's guide opens in the docs window, by a click or Enter", {
  skip: NO_CHROMIUM,
  timeout: 60_000,
}, async () => {
  const page = await openChromium("help-guides");
  try {
    await page.navigate(await page.bundle("test/helpGuides.page.ts"));
    const titles = () =>
      page.ev<string>('[...document.querySelectorAll(".help-list b")].map((b) => b.textContent).join("|")');
    const is = (list: string) =>
      page.until(
        `[...document.querySelectorAll(".help-list b")].map((b) => b.textContent).join("|") === ${JSON.stringify(list)}`,
      );
    await is("Solver|Run a simulation");
    await page.send("Input.insertText", { text: "solver" });
    await is("Solver|Choose a solver|Run a simulation");
    assert.equal(await titles(), "Solver|Choose a solver|Run a simulation");
    assert.doesNotMatch(await page.ev<string>("document.body.innerText"), /unavailable|Nothing matches/i);

    await page.ev('document.querySelectorAll(".help-list li")[1].click()');
    await page.until("window.help.docs().open");
    assert.deepEqual(await page.ev("window.help.docs().at"), { page: "guides/simulate", heading: "choose-a-solver" });
    assert.equal(await page.ev('!!document.querySelector(".help-window")'), false, "Help closed");

    await page.ev("window.help.open()");
    await is("Solver|Run a simulation");
    await page.key("ArrowDown");
    await page.until('!!document.querySelector(".help-page button.key")');
    await page.key("Enter");
    await page.until('window.help.docs().at.page === "guides/simulate" && !window.help.docs().at.heading');
    assert.equal(await page.ev('!!document.querySelector(".help-window")'), false, "Help closed again");
  } finally {
    await page.close();
  }
});
