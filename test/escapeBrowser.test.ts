import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// Escape right after a dialog has gone or come (paperboat#788), in Chromium (escape.page.tsx): it is the dialog's that
// the page shows on top, and the focus stays in a dialog. The key is pressed by the page itself as it sees the change,
// the earliest anyone can, so nothing here depends on how fast the computer is.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("escape", { width: 800, height: 600 });
  url = await page.bundle("test/escape.page.tsx");
});
after(() => page?.close());

const ESCAPE = 'new KeyboardEvent("keydown", { key: "Escape", bubbles: true })';

/** A round in the page: `start` closes ("work") or opens ("later") the dialog above from a timer, and `seen` is
 *  dispatched where the focus is as soon as the page shows that. Returns what is open after, and where the focus is. */
const round = (start: "work" | "later", seen = ESCAPE) => `(async () => {
  const tick = () => new Promise((r) => setTimeout(r, 20));
  const dialog = (title) => document.querySelector('[role="dialog"][aria-label="' + title + '"]');
  document.getElementById("reset").click();
  await tick();
  if ("${start}" === "work") {
    document.getElementById("open").focus();
    document.getElementById("open").click();
    await tick();
  }
  const there = !!dialog("Above");
  const changed = new Promise((done) => {
    new MutationObserver((_, observer) => {
      if (!!dialog("Above") === there) return;
      observer.disconnect();
      document.activeElement.dispatchEvent(${seen});
      done();
    }).observe(document.body, { childList: true, subtree: true });
  });
  document.getElementById("${start}").click();
  await changed;
  await tick();
  const below = dialog("Below");
  const at = document.activeElement;
  return { above: !!dialog("Above"), below: !!below, focus: below ? (below.contains(at) ? "below" : at.tagName) : "" };
})()`;

async function rounds(query: string, script: string, times: number, expected: object) {
  await page.navigate(`${url}${query}`);
  await page.until("!!document.querySelector('[role=\"dialog\"]')");
  for (let i = 0; i < times; i++) assert.deepEqual(await page.ev(script), expected, `round ${i + 1}`);
}

test("Escape as the dialog above goes closes the one below, every time", options, () =>
  rounds("", round("work"), 30, { above: false, below: false, focus: "" }),
);

test("Escape as a dialog opens from awaited work closes that one, not the one below", options, () =>
  rounds("", round("later"), 30, { above: false, below: true, focus: "below" }),
);

test("the focus is back in the dialog below, its opening key gone", options, () =>
  rounds("?gone", round("work", 'new Event("seen")'), 10, { above: false, below: true, focus: "below" }),
);
