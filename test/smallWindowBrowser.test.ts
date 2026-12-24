import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// The kit's menus and popovers in a window 480 px wide and 400 px high, in Chromium (smallWindow.page.tsx): each opens
// inside the window, nothing over it, and one taller than the window scrolls, so its last entry can be reached; at an
// interface scale of 125 % too. With room a menu opens at the pointer, and a submenu beside its item.
// SMALL_SHOTS=<dir> saves a screenshot of each. Skipped where no Chromium is installed.

const W = 480,
  H = 400;
let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("small-window", { width: W, height: H });
  await page.resize(W, H); // the page itself: a window of Chromium's has a least width, and its own bar
  url = await page.bundle("test/smallWindow.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
});
after(() => page?.close());

const mouse = (type: string, x: number, y: number, more = {}) =>
  page.send("Input.dispatchMouseEvent", { type, x, y, pointerType: "mouse", ...more });
const rightClick = async (x: number, y: number) => {
  for (const type of ["mousePressed", "mouseReleased"]) await mouse(type, x, y, { button: "right", clickCount: 1 });
  await page.settle();
};
const middle = (selector: string) => page.middle(`document.querySelector(${JSON.stringify(selector)})`, 2000);
const click = async (selector: string) => {
  await page.click(...(await middle(selector)));
  await page.settle();
};
/** The pointer over the entry of an open menu that starts with `text`, scrolled into view first. */
const over = async (text: string) => {
  const entry = `[...document.querySelectorAll(".menu-item")].filter((b) => b.textContent.trim().startsWith(${JSON.stringify(text)})).pop()`;
  await page.ev(`${entry}.scrollIntoView({ block: "nearest" })`);
  await mouse("mouseMoved", ...(await page.middle(entry, 2000)));
  await page.settle();
};

type Case = { name: string; query?: string; open: () => Promise<unknown>; box: string };
const CASES: Case[] = [
  { name: "a file's menu, the app's own", open: () => rightClick(100, H / 2), box: ".file-menu" },
  { name: "a file's menu, the tree's own", query: "own=0", open: () => rightClick(150, H - 80), box: ".file-menu" },
  {
    name: "Set icon",
    query: "own=0",
    open: async () => {
      await rightClick(...(await middle(".file-row")));
      const at = await page.middle(
        `[...document.querySelectorAll(".file-menu button")].find((b) => b.textContent.startsWith("Set icon"))`,
        2000,
      );
      await page.click(...at);
      await page.settle();
    },
    box: ".pb-emoji-picker",
  },
  {
    name: "a tab's menu",
    open: async () => rightClick(W - 20, (await middle("#tab"))[1]),
    box: ".file-menu",
  },
  { name: "a right-click on the canvas", open: () => rightClick(W - 30, H - 80), box: ".pop-float > .menu" },
  { name: "a key at the foot", open: () => click('[aria-label="More"]'), box: ".pop-float > .menu" },
  {
    name: "a key whose entries come later",
    query: "late=1",
    open: async () => {
      await click('[aria-label="More"]');
      await page.until('document.querySelectorAll(".pop-float .menu-item").length === 14', 40, 50);
      await page.settle();
    },
    box: ".pop-float > .menu",
  },
  { name: "a dropdown's list", open: () => click(".well.select"), box: ".select-float" },
  {
    name: "the folded bar's File",
    open: async () => {
      await click(".menubar-key button");
      await over("File");
    },
    box: ".menu-sub",
  },
  {
    name: "the folded bar's File › Open recent",
    open: async () => {
      await click(".menubar-key button");
      await over("File");
      await over("Open recent");
    },
    box: ".menu-sub .menu-sub",
  },
  { name: "the bar's File", query: "bar=0", open: () => click('[data-menu="file"]'), box: ".menu-wrap > .menu" },
  {
    name: "the bar's File › Open recent",
    query: "bar=0",
    open: async () => {
      await click('[data-menu="file"]');
      await over("Open recent");
    },
    box: ".menu-sub",
  },
  {
    name: "the bar's File › History, low in the menu",
    query: "bar=0",
    open: async () => {
      await click('[data-menu="file"]');
      await over("History");
    },
    box: ".menu-sub",
  },
  { name: "the folder's menu", open: () => click(".ws-well"), box: ".ws-menu" },
  { name: "the runtimes", open: () => click(".runtimes-key button"), box: ".popover.runtimes" },
  {
    name: "the runtimes, none of them",
    query: "runtimes=0",
    open: () => click(".runtimes-key button"),
    box: ".popover.runtimes",
  },
  { name: "the notifications", open: () => click(".notes-anchor button"), box: ".popover.notifications" },
  { name: "the panels", open: () => click(".panels-key button"), box: ".panels-key .popover" },
  { name: "the theme", open: () => click('[aria-label^="Theme"]'), box: ".theme-picker:not(.panels-key) .popover" },
  {
    name: "the recent hubs",
    open: async () => {
      await mouse("mouseMoved", ...(await middle(".pb-hub-pill")));
      await page.settle();
    },
    box: ".pb-hub-peek",
  },
];

const load = async (query: string) => {
  await mouse("mouseMoved", 1, 1);
  await page.navigate(`${url}?${query}`);
  await page.until(`!!document.querySelector(".file-row")`);
  await page.settle();
};
type Seen = { left: number; top: number; right: number; bottom: number; reached: boolean; covered: string[] };
/** Where the last `selector` stands, whether its last entry can be scrolled to, and what is drawn over its corners. */
const look = (selector: string) =>
  page.ev<Seen | null>(`(() => {
    const box = [...document.querySelectorAll(${JSON.stringify(selector)})].pop();
    if (!box) return null;
    const r = box.getBoundingClientRect(), covered = [];
    for (const x of [r.left + 6, r.right - 6]) for (const y of [r.top + 6, r.bottom - 6]) {
      const hit = document.elementFromPoint(x, y);
      if (!box.contains(hit)) covered.push([Math.round(x), Math.round(y), hit?.className ?? "nothing"].join(" "));
    }
    const last = [...box.querySelectorAll("button, [role=option], li")].filter((e) => e.checkVisibility()).pop();
    last?.scrollIntoView({ block: "nearest" });
    const l = (last ?? box).getBoundingClientRect(), hit = document.elementFromPoint(l.left + l.width / 2, l.top + l.height / 2);
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, reached: !!hit && (last ?? box).contains(hit), covered };
  })()`);

for (const scale of ["", "1.25"])
  test(
    `each menu and popover is inside a window of ${W} × ${H} px${scale && `, at a scale of ${scale}`}`,
    options,
    async () => {
      const wrong: string[] = [];
      for (const { name, query = "", open, box } of CASES) {
        await load(`${query}&scale=${scale}`);
        await open();
        await page.save("SMALL_SHOTS", `${name.replace(/\W+/g, "-")}${scale}`, await page.shot());
        const r = await look(box);
        if (!r) {
          wrong.push(`${name}: not opened`);
          continue;
        }
        const at = `${name} [${[r.left, r.top, r.right, r.bottom].map(Math.round)}]`;
        if (r.left < 0 || r.top < 0 || r.right > W || r.bottom > H) wrong.push(`${at}: past the window's edge`);
        else if (r.covered.length) wrong.push(`${at}: cut or covered at ${r.covered.join(", ")}`);
        else if (!r.reached) wrong.push(`${at}: its last entry can't be reached`);
      }
      assert.deepEqual(wrong, []);
    },
  );

test("with room a menu opens at the pointer, and a submenu beside its item", options, async () => {
  await page.resize(1200, 900);
  await load("bar=0");
  const place = async (selector: string) => {
    const r = await look(selector);
    return r && [Math.round(r.left), Math.round(r.top)];
  };
  await rightClick(100, 200);
  assert.deepEqual(await place(".file-menu"), [100, 200], "the app's own menu of a file");
  await load("own=0");
  await rightClick(100, 200);
  assert.deepEqual(await place(".file-menu"), [100, 200], "the tree's own menu");
  await load("bar=0");
  const [x, y] = (await middle("#tab")).map(Math.floor); // whole pixels, as the page is told where the pointer is
  await rightClick(x, y);
  assert.deepEqual(await place(".file-menu"), [x, y], "a tab's menu");
  await load("bar=0");
  await click('[data-menu="file"]');
  await over("Open recent");
  const [item, sub] = await page.ev<[number, number][]>(`[".menu-sub-wrap", ".menu-sub"].map((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return s === ".menu-sub" ? [r.left, r.top] : [r.right, r.top];
  })`);
  assert.deepEqual([sub[0] - item[0], sub[1] - item[1]].map(Math.round), [-4, -6], "a submenu");
  await page.resize(W, H);
});
