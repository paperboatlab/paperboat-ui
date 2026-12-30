// Every window the kit draws (windows.page.tsx), with more in it than fits: at a text size of 125 % in 960 by 600, and in a
// narrow window, its corners stay round, it doesn't scroll as a whole, its keys and × are in sight, and nothing of it is
// cut. In a browser; skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 240_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("windows", { width: 960, height: 600 });
  // an app's own type on its page
  url = await page.bundle("test/windows.page.tsx", {
    body: "margin:0;font:var(--size-sm)/1.45 var(--font-sans);color:var(--text)",
  });
});
after(() => page?.close());

/** What is wrong with the window on top. */
const WRONG = `(() => {
  const d = [...document.querySelectorAll(".dialog")].at(-1);
  const wrong = [], r = d.getBoundingClientRect(), s = getComputedStyle(d);
  const word = (e) => e.tagName.toLowerCase() + "." + [...e.classList].join(".") + " " + (e.textContent || e.ariaLabel || "").slice(0, 30);
  if ([s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomLeftRadius, s.borderBottomRightRadius].some((v) => !(parseFloat(v) >= 4)))
    wrong.push("a square corner");
  if (d.scrollHeight > d.clientHeight + 1 || d.scrollWidth > d.clientWidth + 1) wrong.push("the window scrolls as a whole");
  if (r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) wrong.push("off the screen");
  for (const key of d.querySelectorAll(":scope > .dialog-actions button, :scope > .dialog-head button")) {
    const q = key.getBoundingClientRect();
    if (!q.width) continue;
    if (!key.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2))) wrong.push("a key out of sight: " + word(key));
    if (key.scrollWidth > key.clientWidth + 1) wrong.push("a key cut: " + word(key));
  }
  // what no box scrolls or clips lies inside the window
  const held = (e) => { for (let p = e.parentElement; p && p !== d; p = p.parentElement) if (getComputedStyle(p).overflow !== "visible") return true; };
  for (const e of d.querySelectorAll("*")) {
    const q = e.getBoundingClientRect(), c = getComputedStyle(e);
    if (!q.width || !q.height || c.position === "fixed" || held(e)) continue;
    if (q.right > r.right + 1 || q.left < r.left - 1 || q.bottom > r.bottom + 1 || q.top < r.top - 1) wrong.push("spills out: " + word(e));
  }
  for (const e of d.querySelectorAll("*")) {
    const c = getComputedStyle(e);
    if (e.clientHeight > 1 && c.overflowY === "hidden" && c.textOverflow !== "ellipsis" && e.scrollHeight > e.clientHeight + 2)
      wrong.push("cut: " + word(e));
  }
  return wrong;
})()`;

const open = async (width: number, height: number) => {
  await page.resize(width, height, 1);
  await page.navigate(url);
  assert.ok(await page.until("!!window.at"));
};
const show = async (name: string) => {
  await page.ev(`window.at.show(${JSON.stringify(name)})`);
  assert.ok(await page.until('!!document.querySelector(".dialog")'), `${name} opens`);
  await sleep(150);
  await page.settle();
};

for (const [say, width, height, scale] of [
  ["at a text size of 125 % in 960 by 600", 960, 600, 1.25],
  ["in a narrow window", 640, 640, 1],
] as const)
  test(`every window keeps its corners and keys, and nothing is cut, ${say}`, options, async () => {
    await open(width, height);
    await page.ev(`window.at.scale(${scale})`);
    const found: string[] = [];
    for (const name of await page.ev<string[]>("window.at.names")) {
      await show(name);
      for (const w of await page.ev<string[]>(WRONG)) found.push(`${name}: ${w}`);
    }
    assert.deepEqual(found, []);
  });

test(
  "a question opens on the key that goes on, and on its safe key where the answer loses something",
  options,
  async () => {
    await open(960, 600);
    const at: Record<string, string> = {};
    for (const name of ["offer", "unsaved", "notAHub", "stopped", "confirm", "changed", "askOpen", "otherPlace"]) {
      await show(name);
      at[name] = await page.ev<string>(
        `(() => { const f = document.activeElement; return f.tagName === "BUTTON" ? f.firstChild.textContent : f.tagName; })()`,
      );
    }
    assert.deepEqual(at, {
      offer: "Install and open",
      unsaved: "Save",
      notAHub: "Make it a hub",
      stopped: "Reload",
      confirm: "Cancel", // a red key: Enter deletes nothing
      changed: "Not now",
      askOpen: "Cancel",
      otherPlace: "P", // on the words: Enter does nothing
    });
  },
);
