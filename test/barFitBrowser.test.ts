import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "./browser.ts";

// The bar in a narrow window, in Chromium (barFit.page.tsx, a bar as Malachite builds it): at 1440 px, wide enough for
// the full bar, the page is pixel for pixel the one without useBarFit; at 720, 560 and 480 px the bar without it has
// keys past its edge (or the page scrolls sideways), and with it every key is inside the bar and nothing scrolls, loaded
// at that width or narrowed to it, the window keys following their room. An
// icon-only key names itself in the kit's tooltip (its name and keys, no native title); Alt or F10 opens the Menu key. At
// every interface scale a window fits as a Normal one with its room does.
// BAR_SHOTS=<dir> saves the screenshots, before (without) and after (with). Skipped where no Chromium is installed.

/** Every key in view in the bar, and how far past the bar's inner edge the furthest ends; the page's sideways scroll. */
const MEASURE = `(() => {
  const bar = document.querySelector(".win > .bar"), r = bar.getBoundingClientRect(), s = getComputedStyle(bar), zoom = r.width / bar.offsetWidth;
  const edge = r.right - (parseFloat(s.borderRightWidth) + parseFloat(s.paddingRight)) * zoom;
  const keys = [...bar.querySelectorAll("button, .window-keys-room"), ...document.querySelectorAll(".window-keys button")].filter((k) => k.checkVisibility());
  const past = keys.filter((k) => k.getBoundingClientRect().right > Math.min(edge, innerWidth) + 0.5).map((k) => k.getAttribute("aria-label") || k.className);
  return { past, scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth, fit: bar.dataset.fit ?? "" };
})()`;

const HEIGHT = 400;
let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("bar-fit", { width: 1440, height: HEIGHT });
  url = await page.bundle("test/barFit.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const shot = () => page.shot();
const save = (name: string, png: string) => page.save("BAR_SHOTS", name, png);
const resize = async (width: number) => {
  await page.resize(width, HEIGHT);
  await sleep(200);
};
const open = async (width: number, fit: boolean, theme = "light", more = "") => {
  await resize(width);
  await page.navigate(`${url}?fit=${fit ? 1 : 0}&theme=${theme}${more}`);
  await page.until('document.querySelectorAll(".win > .bar .bend").length');
  await ev("document.fonts.ready.then(() => true)");
  await sleep(400);
};
const measure = () => ev<{ past: string[]; scroll: number; fit: string }>(MEASURE);
// a key, and the time the page takes to answer it
const key = async (k: string) => {
  await page.key(k);
  await sleep(150);
};
const keyDown = async (k: string) => {
  await page.keyDown(k);
  await sleep(150);
};
const keyUp = async (k: string) => {
  await page.keyUp(k);
  await sleep(150);
};
// the pointer over an element, and the tooltip's delay
const hover = async (selector: string) => {
  const c = await ev<{ x: number; y: number }>(
    `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
  );
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y, pointerType: "mouse" });
  await sleep(900);
};
const tip = () => ev<string | null>('document.querySelector(".bar-tip")?.textContent ?? null');
const menu = () => ev<string | null>('document.querySelector(".pop-float .menu")?.getAttribute("aria-label") ?? null');
const check = `document.querySelector(".bend > .key.sm")`;
const seg = `document.querySelector(".seg button[aria-checked='true']")`;

test("wide enough for the full bar, the page is pixel for pixel the one without useBarFit", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(1440, false, theme);
    const before = await shot();
    assert.deepEqual(await measure(), { past: [], scroll: 0, fit: "" }, `${theme} at 1440 the full bar fits`);
    await open(1440, true, theme);
    assert.equal((await measure()).fit, "", `${theme} at 1440: the full bar`);
    assert.ok((await shot()) === before, `${theme} at 1440: pixel for pixel the bar without useBarFit`);
    save(`bar-${theme}-1440`, before);
  }
});

/** The keys of the bar's right end (not the window keys, nor keys in a popover): each one's height and middle. */
const BEND_KEYS = `[...document.querySelectorAll(".win > .bar .bend > .key, .win > .bar .bend > :not(.popover) > .key")]
  .filter((k) => k.checkVisibility()).map((k) => { const r = k.getBoundingClientRect();
    return { key: k.getAttribute("aria-label") || k.textContent.trim() || k.className, h: r.height, mid: r.top + r.height / 2 }; })`;

test(
  "the bar's keys are one height and line up: a labelled small key (Check) as tall as the round ones",
  options,
  async () => {
    for (const [width, fit] of [
      [1440, ""],
      [560, "icons"],
    ] as const) {
      await open(width, true);
      const keys = await ev<{ key: string; h: number; mid: number }[]>(BEND_KEYS);
      assert.ok(
        keys.length >= 5,
        `the split key, Check, runtimes, notifications and panels (${keys.map((k) => k.key)})`,
      );
      assert.ok(
        keys.some((k) => k.key.includes("Check")),
        "Check, a key the app asked to be small, is among them",
      );
      for (const k of keys) {
        assert.equal(k.h, 30, `at ${width}${fit && ` (${fit})`}: ${k.key} is a plain key's 30 px, not ${k.h}`);
        assert.ok(
          Math.abs(k.mid - keys[0].mid) < 0.5,
          `at ${width}: ${k.key} lines up (${k.mid} against ${keys[0].mid})`,
        );
      }
    }
  },
);

test("the bar's keys are one shape: an app's own round key is squared like the kit's", options, async () => {
  for (const [width, theme] of [
    [1440, "light"],
    [1440, "dark"],
    [560, "light"],
  ] as const) {
    await open(width, true, theme, "&console=1");
    save(`shape-${theme}-${width}`, await shot());
    const corners = await ev<string[]>(
      `[...document.querySelectorAll('.win > .bar .bend [aria-label^="Console"], .win > .bar .bend [aria-label^="Notifications"], .win > .bar .bend [aria-label^="Panels"]')].map((k) => getComputedStyle(k).borderRadius)`,
    );
    assert.ok(corners.length >= 3, `the Console, the bell and Panels (${corners})`);
    assert.deepEqual([...new Set(corners)], ["8px"], `at ${width}: one shape`);
    assert.deepEqual((await measure()).past, [], `at ${width} every key is inside the bar`);
  }
});

test("narrow windows: the bar's keys show their icons only so every one fits", options, async () => {
  for (const width of [720, 560, 480]) {
    await open(width, false);
    const was = await measure();
    save(`before-${width}`, await shot());
    assert.ok(
      was.past.length > 0 || was.scroll > 0,
      `without it at ${width} a key is past the bar's edge or the page scrolls (${JSON.stringify(was)})`,
    );
    await open(width, true);
    const now = await measure();
    save(`after-${width}`, await shot());
    assert.deepEqual(now.past, [], `at ${width} every key is inside the bar`);
    assert.equal(now.scroll, 0, `at ${width} nothing scrolls sideways`);
    assert.ok(now.fit === "icons" || now.fit === "icons bare", `at ${width} icons only (${now.fit})`);
  }
  assert.equal((await measure()).fit, "icons bare", "at 480 the wordmark goes too");
});

test("narrowed step by step, the window keys follow their room", options, async () => {
  // the same page narrowed step by step: the window keys follow their room as the bar's fit moves it
  await open(1440, true);
  for (const width of [720, 560, 480]) {
    await resize(1440);
    await resize(width);
    const m = await measure();
    assert.deepEqual(
      m.past,
      [],
      `narrowed from 1440 to ${width} (${m.fit}), every key (the window keys too) is inside the bar`,
    );
  }
  assert.equal(await ev('getComputedStyle(document.querySelector(".wm")).display'), "none");
});

test("at every interface scale a window fits as a Normal one with its room does", options, async () => {
  // every interface scale (scale.ts) in a browser tab, a CSS zoom on the page: a window W px wide at Compact (0.75) has
  // the room of a Normal one W / 0.75 px wide, so it fits as that one does (paperboat-ui#264: at 1440 px Compact
  // showed icons only), and at Large (1.25) the room of one W / 1.25 px wide; every key inside the bar at each, down to
  // the 480 px of room every app fits in (Large at 480 px has 384)
  const normal = new Map<number, string>();
  for (const width of [1920, 1440, 1280, 1152, 960, 800, 768, 720, 640, 600, 576, 480]) {
    await open(width, true);
    normal.set(width, (await measure()).fit);
  }
  for (const scale of [0.75, 1, 1.25]) {
    for (const width of [1440, 960, 720, 600, 480].filter((w) => w / scale >= 480)) {
      await open(width, true, "light", `&scale=${scale}`);
      const m = await measure();
      assert.deepEqual(m.past, [], `at scale ${scale}, ${width} px: every key is inside the bar (${m.fit})`);
      assert.equal(m.scroll, 0, `at scale ${scale}, ${width} px: nothing scrolls sideways`);
      assert.equal(
        m.fit,
        normal.get(width / scale),
        `at scale ${scale}, ${width} px fits as a Normal window ${width / scale} px wide`,
      );
    }
  }
  await open(1440, true, "light", "&scale=0.75");
  assert.equal((await measure()).fit, "", "Compact at 1440 px: the full bar, its labels");
});

test("an icon-only key names itself in the kit's tooltip, never a native title", options, async () => {
  // the tooltips: a key's name and keys, never a native title; the aria-label stays
  await open(720, true);
  assert.equal((await measure()).fit, "icons");
  await hover(".split-key > .key:first-child");
  assert.equal(await tip(), "New noteCtrl N", "New note's tooltip, its name and its keys");
  assert.equal(await ev('document.querySelector(".split-key > .key").getAttribute("aria-label")'), "New note");
  save("tip-720", await shot());
  await hover(".panels-key > .key, .key[aria-label='Panels: show or hide']");
  assert.equal(await tip(), "Panels: show or hide", "the Panels key's tooltip");
  assert.equal(
    await ev(`document.querySelector(".key[aria-label='Panels: show or hide']").hasAttribute("title")`),
    false,
    "no native title beside it",
  );
  assert.deepEqual(
    await ev(
      `[${check}.getAttribute("aria-label"), ${check}.textContent, ${check}.querySelector(".bar-label").getBoundingClientRect().width <= 1]`,
    ),
    ["Check", "Check", true],
    "a key's label goes from view, its name kept for a screen reader as in the full bar, as its aria-label",
  );
  await hover(".bend > .key.sm");
  assert.equal(await tip(), "Check the modelCtrl Shift C");
  await hover(".ws-menu-key");
  assert.equal(await tip(), "Hub: Lab notebook · close", "the menu's key names the hub");
  assert.equal(
    await ev('document.querySelector(".ws-menu-key").getAttribute("aria-label")'),
    "Hub: Lab notebook · close",
    "and says what it does to a screen reader",
  );
  await hover(".ws-well");
  assert.equal(await tip(), "FilesCtrl Shift E", "the name's part is Files, its keys beside it");
  assert.equal(
    await ev('document.querySelector(".ws-well").getAttribute("aria-label")'),
    "Files",
    "a screen reader has it, as the key says what it does",
  );
  assert.deepEqual(
    await ev(
      `[".ws-menu-key .pb-icon", ".ws-well .ws-pic"].map((s) => document.querySelector(s).getBoundingClientRect().width > 1)`,
    ),
    [true, true],
    "each part shows a picture: the glyph, and Files its folder",
  );
  await hover(".menubar-key .key");
  assert.equal(await tip(), "MenuAlt", "the Menu key's tooltip");
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 700, y: 300, pointerType: "mouse" });
  await sleep(100);
  assert.equal(await tip(), null, "leaving the key hides it");
});

test("in a narrow bar a shared hub's window opens inside the page, by keyboard", options, async () => {
  // with the app's folds the menu titles are still shown beside a folded well, its key then near the window's right
  for (const [width, more] of [
    [720, "&folds=1"],
    [640, "&folds=1"],
    [620, "&folds=1"],
    [480, ""],
  ] as const) {
    await open(width, true, "light", `&shared=1${more}`);
    await ev('document.querySelector(".ws-menu-key").focus()');
    await key("Enter");
    const box = await ev<{ left: number; right: number; keys: string[] }>(`(() => {
      const view = document.querySelector(".pb-hub-window"), r = view.getBoundingClientRect();
      return { left: r.left, right: r.right, keys: [...view.querySelectorAll(".detail-end .key")].map((k) => k.textContent) };
    })()`);
    assert.deepEqual(box.keys, ["Sign out"]);
    assert.ok(box.left >= 0 && box.right <= width, `at ${width} the window is in the page (${box.left}, ${box.right})`);
    assert.deepEqual((await measure()).past, [], `at ${width} every key is still inside the bar`);
    save(`shared-window-${width}`, await shot());
    const at = () => ev<string>("document.activeElement.textContent");
    for (let tabs = 0; tabs < 6 && (await at()) !== "Sign out"; tabs++) await key("Tab");
    assert.equal(await at(), "Sign out", `at ${width} Sign out is reached by Tab`);
    await key("Enter");
    assert.equal(await ev("window.ran"), "ws.signOut");
    assert.equal(await ev("document.activeElement.className"), "ws-menu-key", "the focus back on the key");
  }
});

test("Alt or F10 opens the Menu key; Alt in a chord opens nothing", options, async () => {
  // the keyboard: Alt alone opens the Menu key, its first menu focused; → opens File; Enter runs its first item
  await key("Alt");
  assert.equal(await menu(), "Menu", "Alt opens the Menu key");
  assert.equal(await ev("document.activeElement?.textContent"), "File");
  await key("ArrowRight");
  await key("Enter");
  assert.equal(await ev("window.ran"), "file.new", "File › New note ran");
  assert.equal(await menu(), null, "and the menu closed");
  await key("F10");
  assert.equal(await menu(), "Menu", "F10 opens it too");
  await key("Escape");
  assert.equal(await menu(), null, "Esc closes it");
  assert.equal(
    await ev('document.activeElement?.getAttribute("aria-label")'),
    "Menu",
    "the focus back on the Menu key",
  );
  // Home and End, in the folded key's menu and in one of the bar's menus inside it
  await key("Alt");
  await key("End");
  assert.equal(await ev("document.activeElement?.textContent"), "Help", "End: the last menu");
  await key("Home");
  assert.equal(await ev("document.activeElement?.textContent"), "File", "Home: the first");
  await key("ArrowRight");
  await key("End");
  assert.equal(await ev("document.activeElement?.textContent"), "SaveCtrl S", "End in File: its last item");
  await key("Home");
  assert.equal(await ev("document.activeElement?.textContent"), "New noteCtrl N", "Home in File: its first");
  await key("Escape");
  assert.equal(await menu(), null, "Esc closes it");
  // Alt as part of a chord opens nothing
  await keyDown("Alt");
  await key("x");
  await keyUp("Alt");
  assert.equal(await menu(), null, "Alt X opens nothing");
});

test("an app's own folds come first, in order, the kit's after them", options, async () => {
  // an app's own folds come first, in order (the well shrinks, then the view switch shows its pictures), the kit's
  // after them; at 1440 still the full bar
  await open(1440, true, "light", "&folds=1");
  assert.equal((await measure()).fit, "");
  assert.equal(await ev('document.querySelectorAll("[data-bar-folded]").length'), 0);
  assert.equal(
    await ev('getComputedStyle(document.querySelector(".seg .bar-icon")).display'),
    "none",
    "no pictures in the full bar",
  );
  const fits: string[] = [];
  let pictures = 0;
  // the well's two parts: the glyph's key keeps its width as the well folds, the name gives up its own, down to 72 px
  const well = () =>
    ev<{ key: number; wrap: number; cut: boolean }>(`(() => {
      const nm = document.querySelector(".ws-well .nm");
      return {
        key: document.querySelector(".ws-menu-key").getBoundingClientRect().width,
        wrap: document.querySelector(".ws-well-wrap").getBoundingClientRect().width,
        cut: nm.scrollWidth > nm.clientWidth,
      };
    })()`);
  const full = (await well()).key;
  let narrowest = { wrap: Infinity, cut: false };
  for (let width = 1100; width >= 560; width -= 20) {
    await resize(width);
    const m = await measure();
    assert.deepEqual(m.past, [], `with the app's folds at ${width} every key is inside the bar (${m.fit})`);
    const w = await well();
    assert.ok(w.wrap >= 72, `at ${width} the well keeps 72 px (${w.wrap})`);
    if (!m.fit.includes("icons")) assert.equal(w.key, full, `at ${width} (${m.fit}) the glyph's key is whole`);
    if (m.fit === "fold1" && w.wrap < narrowest.wrap) narrowest = w;
    fits.push(m.fit);
    if (m.fit === "fold1 fold2" && !pictures) pictures = width;
  }
  assert.ok(fits.includes("fold1"), `the well's fold alone at some width (${[...new Set(fits)].join(", ")})`);
  assert.ok(narrowest.cut, `at its narrowest (${narrowest.wrap} px) the name ends in an ellipsis`);
  assert.ok(pictures, `then the view switch's (${[...new Set(fits)].join(", ")})`);
  assert.equal(fits.at(-1), "fold1 fold2 icons bare", "and the kit's after them");
  await resize(pictures);
  assert.deepEqual(
    await ev(
      `[${seg}.querySelector(".bar-label").getBoundingClientRect().width <= 1, getComputedStyle(${seg}.querySelector(".bar-icon")).display !== "none", ${seg}.textContent, ${seg}.hasAttribute("title"), ${seg}.getAttribute("aria-label")]`,
    ),
    [true, true, "One page", false, "One page"],
    "folded: its picture, its name for a screen reader (its aria-label), its title aside",
  );
  assert.equal(
    await ev('getComputedStyle(document.querySelector(".menubar")).display !== "none"'),
    true,
    "the menus still there",
  );
  await hover(".seg button[aria-checked='true']");
  assert.equal(await tip(), "One page: A page at a time", "the kit's tooltip names it");
  await resize(480);
  assert.equal(await ev('getComputedStyle(document.querySelector(".menubar")).display'), "none");
  assert.deepEqual(
    await ev(
      '[getComputedStyle(document.querySelector(".win")).minWidth, document.querySelector(".win > .bar").dataset.fit]',
    ),
    ["560px", "fold1 fold2 icons bare"],
    "below its least width the window keeps it (the page scrolls)",
  );
  await resize(1440);
  assert.deepEqual(
    await ev(
      `[document.querySelectorAll("[data-bar-folded]").length, ${seg}.getAttribute("title"), ${seg}.hasAttribute("aria-label")]`,
    ),
    [0, "A page at a time", false],
    "unfolded, as it was",
  );
});

test("wide again: the full bar, the titles back as they were, and Alt opens nothing", options, async () => {
  // wide again: the full bar, the titles back as they were, and Alt opens nothing
  await open(720, true);
  await resize(1440);
  assert.equal((await measure()).fit, "");
  assert.equal(
    await ev(`document.querySelector(".key[aria-label='Panels: show or hide']").getAttribute("title")`),
    "Panels: show or hide",
  );
  assert.deepEqual(
    await ev(`[${check}.getAttribute("title"), ${check}.hasAttribute("aria-label")]`),
    ["Check the model (Ctrl Shift C)", false],
    "Check as it was",
  );
  assert.deepEqual(
    await ev(
      `[document.querySelector(".ws-well").getAttribute("aria-label"), document.querySelector(".ws-menu-key").getAttribute("title"), document.querySelector(".ws-well").getAttribute("title"), getComputedStyle(document.querySelector(".ws-pic")).display]`,
    ),
    ["Files", "Hub: Lab notebook · close", "Files (Ctrl Shift E)", "none"],
    "the control named and titled as before the fit, the name in view and no Files picture",
  );
  await key("Alt");
  assert.equal(await menu(), null, "the full bar: Alt as before");
});

/** The hub pill in the bar: its width, its name's (cut or whole), its glyph's, the words in view after it, and whether
 *  its parts keep clear of each other and inside it. */
const PILL = `(() => {
  const pill = document.querySelector(".pb-hub-pill"), box = pill.getBoundingClientRect();
  const parts = [...pill.children].filter((el) => el.checkVisibility()).map((el) => el.getBoundingClientRect());
  const seen = (name) => { const el = pill.querySelector(".pb-hub-pill-" + name); return !!el && el.checkVisibility(); };
  const name = pill.querySelector(".pb-hub-pill-name"), words = pill.querySelector(".pb-hub-pill-status > :last-child");
  return {
    width: box.width, glyph: parts[0].width, name: seen("name"), cut: name.scrollWidth > name.clientWidth,
    place: seen("place") || seen("address") || seen("sep"),
    status: words ? words.checkVisibility() && words.scrollWidth <= words.clientWidth + 1 : null,
    marks: [...pill.querySelectorAll(".pb-hub-pill-status > :first-child")].filter((el) => el.checkVisibility()).length,
    apart: parts.every((r, i) => r.right <= box.right && (!i || r.left > parts[i - 1].right)),
  };
})()`;
type Pill = {
  width: number;
  glyph: number;
  name: boolean;
  cut: boolean;
  place: boolean;
  status: boolean | null;
  marks: number;
  apart: boolean;
};

test(
  "the hub pill gives up its place or address, then its name's width, as the well; never its glyph or its status",
  options,
  async () => {
    for (const hub of ["local", "missing", "available", "unavailable", "signin"]) {
      const status = hub === "local" ? null : true;
      await open(1600, true, "light", `&hub=${hub}`);
      const full = await ev<Pill>(PILL);
      assert.equal((await measure()).fit, "", `${hub}: the full bar at 1600`);
      assert.ok(full.name && !full.cut && full.place && full.status === status, `${hub}: all of it in the full bar`);
      const seen: Record<string, Pill[]> = {};
      for (let width = 1590; width >= 560 && !seen["fold1 icons"]; width -= 10) {
        await page.resize(width, HEIGHT);
        await page.settle();
        const m = await measure();
        const pill = await ev<Pill>(PILL);
        assert.deepEqual(m.past, [], `${hub} at ${width} every key is inside the bar (${m.fit})`);
        assert.ok(pill.apart, `${hub} at ${width} (${m.fit}) the pill's parts are apart and inside it`);
        assert.equal(pill.glyph, 16, `${hub} at ${width} (${m.fit}) the glyph is whole`);
        seen[m.fit] = [...(seen[m.fit] ?? []), pill];
      }
      const folded = seen.fold1 ?? [];
      assert.ok(folded.length > 3, `${hub}: the pill's fold comes first (${Object.keys(seen).join(", ")})`);
      assert.ok(
        folded.every((p) => p.name && !p.place && p.status === status),
        `${hub}: folded, its name and its status are there, its place or address is not`,
      );
      assert.ok(!folded[0].cut, `${hub}: with the place gone the name is whole at first`);
      const least = folded.at(-1)!;
      assert.ok(least.cut, `${hub}: then it ends in an ellipsis (${least.width} px)`);
      if (hub === "local")
        assert.ok(least.width >= 72 && least.width < 82, `down to the well's 72 px (${least.width}, in steps of 10)`);
      const icons = seen["fold1 icons"]?.[0];
      assert.ok(icons, `${hub}: the kit's icons only come after it`);
      assert.ok(!icons.name && !icons.place, `${hub}: there the glyph stands alone`);
      if (status) {
        assert.equal(icons.marks, 1, `${hub}: with its status's mark`);
        assert.equal(icons.status, hub === "signin", `${hub}: whose words stay only where there is no mark`);
      }
    }
  },
);

test("a folded hub pill names itself in the kit's tooltip, never over its recent hubs", options, async () => {
  const full = "Furuta Lab Rotary Pendulum · local (/home/ada/Furuta Lab Rotary Pendulum)";
  const pill = 'document.querySelector(".pb-hub-pill")';
  await open(1000, true, "light", "&hub=local");
  assert.equal((await measure()).fit, "fold1");
  await hover(".pb-hub-pill");
  assert.equal(await tip(), full, "its whole name, and its place");
  assert.deepEqual(
    await ev(`[${pill}.getAttribute("aria-label"), ${pill}.hasAttribute("title")]`),
    [full, false],
    "the same for a screen reader, and no native title beside it",
  );
  await open(1000, true, "light", "&hub=local&recent=1");
  await hover(".pb-hub-pill");
  assert.deepEqual(
    await ev(`[!!document.querySelector(".pb-hub-peek"), ${pill}.hasAttribute("title")]`),
    [true, false],
    "its recent hubs are open under it",
  );
  assert.equal(await tip(), null, "with no tooltip over them");
});
