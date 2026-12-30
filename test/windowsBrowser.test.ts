// Every window the kit draws (windows.page.tsx), with more in it than fits: at a text size of 125 % in 960 by 600, and in a
// narrow window, its corners stay round, it doesn't scroll as a whole, its keys and × are in sight, and nothing of it is
// cut. In a browser; skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { windowFaults } from "../src/window-rules.js";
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
      for (const w of await page.ev<string[]>(`(${windowFaults})()`)) found.push(`${name}: ${w}`);
    }
    assert.deepEqual(found, []);
  });

test(
  "the kit's finders are framed as the apps are, their key in the bar and no keys at the foot",
  options,
  async () => {
    await open(1280, 800);
    const found: unknown[] = [];
    for (const name of ["open", "save", "transfer", "settings", "help", "hubWindow", "packages", "valueTable"]) {
      await show(name);
      found.push(
        await page.ev(`((d) => [${JSON.stringify(name)}, d.classList.contains("frame"), !!d.querySelector(".dialog-actions"),
        [...d.querySelectorAll(".dialog-head .key:not(.round)")].map((k) => k.textContent).join()])(document.querySelector(".dialog"))`),
      );
    }
    assert.deepEqual(found, [
      ["open", true, false, "Open"],
      ["save", true, false, "Save"],
      ["transfer", true, false, "Export kind 0"],
      ["settings", true, false, ""],
      ["help", true, false, ""],
      ["hubWindow", true, false, ""],
      ["packages", true, false, ""],
      ["valueTable", true, false, ""],
    ]);
  },
);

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

test("a list in a sheet scrolls by itself, its foot in sight", options, async () => {
  await open(960, 600);
  await show("trash");
  assert.deepEqual(
    await page.ev(`((card, list, foot) => [
      card.scrollHeight - card.clientHeight,
      list.scrollHeight > list.clientHeight,
      foot.getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom,
    ])(...[".pb-sheet", ".trash-list", ".trash-foot"].map((s) => document.querySelector(s)))`),
    [0, true, true],
  );
});
