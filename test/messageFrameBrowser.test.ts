import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// A picked message's frame shows on all four sides (messageFrame.page.tsx): the list scrolls, so it cuts whatever is
// drawn outside a card at its edges, and the first and last cards lie on them.
// MESSAGE_SHOTS=<dir> saves pictures.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("message-frame");
  await page.resize(440, 220, 3);
  url = await page.bundle("test/messageFrame.page.tsx", { body: "margin:0" });
});
after(() => page?.close());

const card = (at: number) => `[...document.querySelectorAll(".msg")].at(${at})`;
/** How far inside the list the card's frame stays, at its nearest side: less than 0 is cut off. */
const inside = (at: number) =>
  page.ev<number>(`((c) => { const s = getComputedStyle(c), a = c.getBoundingClientRect();
    const b = c.closest(".messages-list").getBoundingClientRect();
    const out = s.outlineStyle === "none" ? NaN : parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth);
    return Math.min(a.left - b.left, a.top - b.top, b.right - a.right, b.bottom - a.bottom) - out; })(${card(at)})`);

for (const theme of ["light", "dark"]) {
  test(`the first and the last message's frame show whole: ${theme}`, options, async () => {
    await page.navigate(`${url}?theme=${theme}`);
    await page.until('!!document.querySelector(".msg")');
    await page.ev("document.fonts.ready.then(() => true)");
    for (const [at, name] of [
      [0, "first"],
      [-1, "last"],
    ] as const) {
      await page.ev(`${card(at)}.scrollIntoView({ block: "nearest" })`);
      await page.click(...(await page.middle(card(at))));
      assert.ok(await page.until(`${card(at)}.getAttribute("aria-pressed") === "true"`), `${name} is picked`);
      await page.ev("document.activeElement.blur()");
      // the pointer away, so the picture has no hover in it
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 });
      page.save("MESSAGE_SHOTS", `${name}-${theme}`, await page.shot());
      assert.ok((await inside(at)) >= -0.5, `${name}, picked: ${await inside(at)} px inside the list`);
    }
  });
}
