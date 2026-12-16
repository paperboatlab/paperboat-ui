import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// The main view keeps its width, in Chromium (panelFit.page.tsx, a frame as Julix builds it): at 1440 px, wide enough
// for everything, the page is pixel for pixel the one without usePanelFit; at 1280, 879, 720 and 480 px with every
// panel open, the script keeps its 320 px (or all the room there is once every side panel is a slim bar) and no panel
// covers another, where without it the script is squeezed under its minimum; a folded panel opened again docks if it
// fits, else lies over the script without squeezing it, and a click in the script or Esc folds it again.
// FIT_SHOTS=<dir> saves the screenshots, before (without) and after (with). Skipped where no Chromium is installed.

type Box = { name: string; cls: string; x: number; y: number; w: number; h: number };
type Fit = { folded: string[]; overlay: string | null };
const MAIN = 320,
  SLIMS = 3 * 38,
  HEIGHT = 760;
const FIXED = (width: number) => (width > 860 ? 52 + 14 : 14) + 3 * 14 + 2 + 2 * 14 + 14; // panelFit.page.tsx

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("panel-fit", { width: 1440, height: HEIGHT });
  url = await page.bundle("test/panelFit.page.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const fit = () => ev<Fit>("window.fit");
const overlay = async () => (await fit()).overlay;
const shot = () => page.shot();
const save = (name: string, png: string) => page.save("FIT_SHOTS", name, png);
const settle = () => page.settle(); // the panels' slide (--slide)
const boxes = () =>
  ev<Box[]>(`[...document.querySelectorAll(".rail, .bar, .panel, .panel-inner, .split-pane, .bay")].map((e) => {
    const r = e.getBoundingClientRect();
    return { name: (e.getAttribute("aria-label") ?? e.parentElement?.getAttribute("aria-label") + " card") , cls: e.className, x: r.x, y: r.y, w: r.width, h: r.height };
  })`);
const at = (bs: Box[], n: string) => bs.find((b) => b.name === n) as Box;
const open = async (width: number, fit: boolean, theme = "light", more = "") => {
  await page.resize(width, HEIGHT);
  await page.navigate(`${url}?fit=${fit ? 1 : 0}&theme=${theme}${more}`);
  await page.until('document.querySelectorAll("#script").length');
  await ev("document.fonts.ready.then(() => true)");
  await settle();
};
const resize = async (width: number) => {
  await page.resize(width, HEIGHT);
  await settle();
};
const click = async (x: number, y: number) => {
  await page.click(x, y);
  await settle();
};
const clickOn = (b: Box) => click(b.x + b.w / 2, b.y + Math.min(b.h / 2, 120));
const esc = async () => {
  await page.key("Escape");
  await settle();
};
// two cards side by side in the row overlap when one starts before the other ends (a slim bar is a card too)
const overlaps = (bs: Box[]) => {
  const row = ["Files", "Workspace"].map((n) => at(bs, n)).concat(bs.filter((b) => /\bbay\b/.test(b.cls)));
  const bay = [at(bs, "Script"), at(bs, "Figure 1")];
  const out: string[] = [];
  for (const set of [row, bay])
    for (const a of set)
      for (const b of set) if (a !== b && a.x < b.x && a.x + a.w > b.x + 0.5) out.push(`${a.name} over ${b.name}`);
  return out;
};

test("wide enough for everything, the page is pixel for pixel the one without usePanelFit", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(1440, false, theme);
    const without = await shot();
    await open(1440, true, theme);
    assert.deepEqual(await fit(), { folded: [], overlay: null }, `${theme} at 1440: nothing folds`);
    assert.ok((await shot()) === without, `${theme} at 1440: pixel for pixel the page without usePanelFit`);
    save(`fit-${theme}-1440`, without);
  }
});

test(
  "narrow windows: the side panels fold so the script keeps its width and no panel covers another",
  options,
  async () => {
    for (const width of [1280, 879, 720, 480]) {
      await open(width, false);
      const was = await boxes();
      save(`before-${width}`, await shot());
      assert.ok(
        at(was, "Script").w < MAIN || overlaps(was).length > 0,
        `without it at ${width} the script is squeezed (${at(was, "Script").w} px) or a panel covers another`,
      );
      await open(width, true);
      const now = await boxes();
      save(`after-${width}`, await shot());
      const room = width - FIXED(width);
      assert.ok(
        at(now, "Script").w >= Math.min(MAIN, room - SLIMS) - 0.5,
        `at ${width} the script keeps ${MAIN} px or all there is (${at(now, "Script").w} px)`,
      );
      assert.deepEqual(overlaps(now), [], `at ${width} no panel covers another`);
      assert.ok(at(now, "Script").w > at(was, "Script").w, `at ${width} the script is wider than without it`);
    }
  },
);

test("a folded panel opened again docks where it fits, the one opened before it folding instead", options, async () => {
  // 1280: the Workspace folds (the Figure and Files fit)
  await open(1280, true);
  assert.deepEqual(await fit(), { folded: ["r"], overlay: null });
  await clickOn(at(await boxes(), "Workspace"));
  assert.deepEqual(await fit(), { folded: ["l"], overlay: null }, "the Workspace docks, Files folds");
  assert.deepEqual(overlaps(await boxes()), []);
});

test(
  "where nothing fits, a folded panel lies over the script; a click in the script or Esc folds it",
  options,
  async () => {
    await open(720, true);
    assert.deepEqual(await fit(), { folded: ["f", "l", "r"], overlay: null });
    const still = await boxes();
    await clickOn(at(still, "Workspace"));
    let over = await boxes();
    assert.equal(await overlay(), "r", "the Workspace lies over the script");
    assert.equal(at(over, "Script").w, at(still, "Script").w, "the script isn't squeezed");
    const card = at(over, "Workspace card");
    assert.ok(
      Math.abs(card.w - 300) <= 2 && card.x < at(over, "Script").x + at(over, "Script").w,
      `the Workspace card at its width over the script (${JSON.stringify(card)})`,
    );
    save("overlay-720", await shot());
    await clickOn(at(over, "Script"));
    assert.deepEqual(await fit(), { folded: ["f", "l", "r"], overlay: null }, "a click in the script folds it again");
    await clickOn(at(await boxes(), "Files"));
    over = await boxes();
    assert.equal(await overlay(), "l", "Files lies over the script");
    assert.ok(Math.abs(at(over, "Files card").x - at(over, "Files").x) <= 1, "from the left edge");
    await esc();
    assert.equal(await overlay(), null, "Esc folds it again");
    assert.equal(
      await ev("document.activeElement?.getAttribute('aria-label')"),
      "Show Files",
      "the focus back on Files' slim bar",
    );
    // the focus goes into the overlay
    await clickOn(at(await boxes(), "Figure 1"));
    assert.equal(await overlay(), "f");
    assert.ok(
      await ev("!!document.activeElement?.closest('[aria-label=\"Figure 1\"]')"),
      "the focus in the Figure's card",
    );
  },
);

test(
  "a panel the user hides stays hidden; one they only looked at too; one they keep open docks",
  options,
  async () => {
    // its hide key hides it: the user closed it, so it stays hidden once the window is wide again
    await ev(`document.querySelector('[aria-label="Figure 1"] .hide-key').click()`);
    await settle();
    assert.deepEqual(await fit(), { folded: ["l", "r"], overlay: null }, "the hide key hides the Figure");
    assert.equal(await ev("window.user.f"), true, "and the user's layout says so");

    // widening again: the layout the user had, every panel open but the one they hid
    await resize(1440);
    assert.deepEqual(await fit(), { folded: [], overlay: null }, "wide again, every panel docked");
    assert.deepEqual(
      await ev("window.user"),
      { l: false, f: true, b: false, r: false },
      "the Figure the user hid stays hidden",
    );

    // a look at a panel the user had hidden: Esc puts it back hidden, so widening reopens nothing they closed
    await resize(720);
    await clickOn(at(await boxes(), "Figure 1"));
    assert.equal(await overlay(), "f", "the Figure lies over the script");
    await esc();
    assert.equal(await overlay(), null);
    await resize(1440);
    assert.deepEqual(
      await ev("window.user"),
      { l: false, f: true, b: false, r: false },
      "wide again, the Figure still hidden",
    );
    // opened over the script and the window widened while it is: the user opened it, and it docks
    await resize(720);
    await clickOn(at(await boxes(), "Figure 1"));
    await resize(1440);
    assert.deepEqual(await fit(), { folded: [], overlay: null });
    assert.deepEqual(await ev("window.user"), { l: false, f: false, b: false, r: false }, "the Figure opened, docked");
  },
);

test("a look is not a change: widening after it brings back the layout from before it", options, async () => {
  // a panel looked at and put away doesn't become the one opened last, so widening brings back the layout the window
  // had (the Workspace folded, Files and the Figure docked), not Files folded instead
  await open(1280, true);
  assert.deepEqual(await fit(), { folded: ["r"], overlay: null });
  await resize(720);
  await clickOn(at(await boxes(), "Workspace"));
  assert.equal(await overlay(), "r");
  await esc();
  await resize(1280);
  assert.deepEqual(await fit(), { folded: ["r"], overlay: null }, "after a look, the same layout as before it");
  // the same with a click in the script to put it away
  await resize(720);
  await clickOn(at(await boxes(), "Workspace"));
  await clickOn(at(await boxes(), "Script"));
  await resize(1280);
  assert.deepEqual(
    await fit(),
    { folded: ["r"], overlay: null },
    "after a look put away with a click, the same layout",
  );
  // kept open while the window widens, it is the user's: it docks and stays, Files folding as before
  await resize(720);
  await clickOn(at(await boxes(), "Workspace"));
  await resize(1280);
  assert.deepEqual(await fit(), { folded: ["l"], overlay: null }, "kept open: the Workspace docks");
});

test("an overlay stays inside the window and leaves some of the main view showing", options, async () => {
  // an overlay that isn't at the window's edge (the Figure, the Workspace's slim bar to its right) stays inside the
  // window, and however wide, it leaves some of the main view showing: a click there folds it
  await open(1280, true);
  await ev("window.setFig(440), true");
  await settle();
  await resize(480);
  await clickOn(at(await boxes(), "Figure 1"));
  assert.equal(await overlay(), "f");
  let bs = await boxes();
  const fig = at(bs, "Figure 1 card"),
    script = at(bs, "Script");
  save("overlay-figure-480", await shot());
  assert.ok(fig.x >= 14 - 0.5, `the Figure's card inside the window (x ${fig.x})`);
  assert.ok(fig.x + fig.w <= at(bs, "Figure 1").x + at(bs, "Figure 1").w + 1.5, "still anchored at its slim bar");
  assert.ok(
    fig.x >= script.x + 48 - 0.5,
    `some of the script still shows beside it (card at ${fig.x}, script at ${script.x})`,
  );
  await click(script.x + 20, script.y + 60);
  assert.equal(await overlay(), null, "a click in what shows of the script folds it");
  // Files from the left edge: the same cap on its right side
  await clickOn(at(await boxes(), "Files"));
  bs = await boxes();
  assert.ok(
    at(bs, "Files card").x + at(bs, "Files card").w <= at(bs, "Script").x + at(bs, "Script").w - 48 + 0.5,
    "Files leaves some of the script showing",
  );
  await esc();
});

test(
  "with a canvas on screen, Esc folds the overlay first and only the next one reaches the canvas",
  options,
  async () => {
    await open(720, true, "light", "&canvas=1");
    await clickOn(at(await boxes(), "Workspace"));
    assert.equal(await overlay(), "r");
    await esc();
    assert.equal(await overlay(), null, "Esc in the card folds it, a canvas on screen or not");
    assert.equal(await ev("window.escapes"), 0, "the canvas didn't take that Esc");
    await esc();
    assert.equal(await ev("window.escapes"), 1, "the next Esc reaches the canvas");
    // opened from the main view (a key there), the focus stays in the main view: Esc there folds it too
    await ev("document.getElementById('sbtn').focus(), window.show('r'), true");
    await settle();
    assert.equal(await overlay(), "r");
    assert.equal(await ev("document.activeElement?.id"), "sbtn");
    await esc();
    assert.equal(await overlay(), null, "Esc in the main view folds it");
    assert.equal(await ev("window.escapes"), 1, "and doesn't reach the canvas");
    await esc();
    assert.equal(await ev("window.escapes"), 2);
  },
);

// a panel that hides with the focus in it: the focus goes to the main view, and back when the panel is shown (malachite#255)
test(
  "a docked panel hidden from the keyboard hands the focus to the main view, and takes it back when shown",
  options,
  async () => {
    await open(1440, true);
    const active = () =>
      ev<string>(
        `(() => { const a = document.activeElement; return a === document.body ? "body" : (a.id || a.getAttribute("aria-label") || a.tagName); })()`,
      );
    // the focus on Files' hide key (the Enter below is the keyboard's click on it)
    await ev(`document.querySelector('[aria-label="Hide Files"]').focus()`);
    assert.equal(await active(), "Hide Files");
    await page.key("Enter");
    await settle();
    assert.equal(
      await ev<boolean>(`!!document.querySelector('.panel[aria-label="Files"].hidden')`),
      true,
      "Files is hidden",
    );
    assert.equal(await active(), "script", "the focus is on the main view, not dropped on the body");
    // the view itself, not its first key: an Enter there presses nothing
    await ev(`document.getElementById("sbtn").onclick = () => { window.pressed = true; }`);
    await page.key("Enter");
    assert.equal(await ev<boolean>("!!window.pressed"), false, "Enter presses no key of the main view");
    assert.equal(
      await ev<string>(`getComputedStyle(document.getElementById("script")).outlineStyle`),
      "none",
      "no ring",
    );
    // shown again (the app's key does the same): the focus is back where it was
    await ev(`window.show("l")`);
    await settle();
    assert.equal(await active(), "Hide Files", "the focus is back on the panel's key");
    // a focus the user put elsewhere is not taken: hide with the focus in the main view, show, the focus stays there
    await ev(`document.getElementById("sbtn").focus()`);
    await ev(`document.querySelector('[aria-label="Hide Files"]').click()`);
    await settle();
    await ev(`document.getElementById("sbtn").focus()`);
    await ev(`window.show("l")`);
    await settle();
    assert.equal(await active(), "sbtn", "the user's own focus stays");
  },
);
