import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, CTRL, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// While the window's server is gone (ServerGone holds the window, holdWindow), the window keys that float over its scrim
// still work: the window can be minimized, maximized and closed. Nothing else of the page takes a press or a key
// (paperboat#698). Skipped where no Chromium is installed.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("server-gone-keys", { width: 900, height: 500 });
  url = await page.bundle("test/serverGoneKeys.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
});
after(() => page?.close());

/** A real press in the middle of what `selector` finds, wherever that lands. */
async function press(selector: string) {
  const [x, y] = await page.ev<[number, number]>(
    `(() => { const b = document.querySelector('${selector}').getBoundingClientRect();
      return [b.left + b.width / 2, b.top + b.height / 2]; })()`,
  );
  await page.click(x, y);
}
/** What was done since the last look. */
const done = () => page.ev<string[]>("window.did.splice(0)");
const focused = () =>
  page.ev<string>(`document.activeElement.getAttribute("aria-label") ?? document.activeElement.textContent`);
const key = (name: string) => `.window-keys [aria-label="${name}"]`;

test(
  "the window keys work while the server-gone dialog stands, and nothing else of the page does",
  options,
  async () => {
    await page.navigate(url);
    await page.until('!!document.querySelector(".window-keys")');
    await press("#over button");
    assert.deepEqual(await done(), ["page pressed"], "before: the page's own key works");

    await page.ev("window.gone()");
    await page.until('!!document.querySelector(".dialog.server-gone")');
    await sleep(300);
    for (const name of ["Minimize", "Maximize", "Close"]) await press(key(name));
    assert.deepEqual(await done(), ["minimize", "maximize", "close"]);
    await press("#over button");
    await press(".bar .wm"); // the bar, under the scrim
    assert.deepEqual(await done(), [], "the page takes no press");

    // a press leaves the focus on the window key: its keys press it, unheard by the page, and Tab goes back in
    await press(key("Minimize"));
    await done();
    await page.key("Enter");
    assert.deepEqual(await done(), ["minimize"], "Enter presses the focused window key, and the page doesn't hear it");
    await page.key("k", CTRL);
    assert.deepEqual(await done(), [], "no chord");
    await page.key("Tab");
    assert.equal(await focused(), "Close window", "Tab goes back into the dialog, at its first key");
    assert.deepEqual(await done(), []);
  },
);
