// Malachite reader's frame in Chromium (demo/reader.tsx, the mockup's guide; paperboat-ui#300). Wide (1280 px): the
// contents docked at 272 px, the page in the bay, On this page at the right, the lockup in Funnel Display; scrolling the
// page moves On this page's mark. At 480 px: the contents a slim bar, On this page gone, the bar fitted to its icons,
// nothing wider than the window; Ctrl B lays the contents over the page, a page chosen there folds them again. Light and
// dark. READER_SHOTS=<dir> saves the screenshots. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { MOD, type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

type Box = { x: number; y: number; w: number; h: number };
const HEIGHT = 760;
let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("reader", { width: 1280, height: HEIGHT });
  url = await page.bundle("demo/reader.tsx", { body: "margin:0;height:100vh", root: "height:100%" });
  // the marks beside the page, where AppMark looks for them in an app
  fs.cpSync(path.join(import.meta.dirname, "../src/marks"), path.join(page.dir, "marks"), { recursive: true });
});
after(() => page?.close());

const ev = <T>(expression: string) => page.ev<T>(expression);
const box = (sel: string) =>
  ev<Box | null>(
    `(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
  );
const has = (sel: string, cls: string) =>
  ev<boolean>(`!!document.querySelector(${JSON.stringify(sel)})?.classList.contains(${JSON.stringify(cls)})`);
const open = async (width: number, query = "") => {
  await page.resize(width, HEIGHT);
  await page.navigate(`${url}?${query}`);
  await page.until('!!document.querySelector(".pb-reader-page")');
  await ev("document.fonts.ready.then(() => true)");
  await page.settle();
};
const shoot = async (name: string) => page.save("READER_SHOTS", name, await page.shot());
const clickOn = async (sel: string, text?: string) => {
  const b = await ev<Box>(`(() => {
    const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => ${text === undefined ? "true" : `e.textContent === ${JSON.stringify(text)}`});
    const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height };
  })()`);
  await page.click(b.x + b.w / 2, b.y + b.h / 2);
  await page.settle();
};
// nothing wider than the window: the page doesn't scroll sideways, and no part of the bar runs past its edge
const fitsWidth = async (width: number) => {
  assert.ok((await ev<number>("document.documentElement.scrollWidth")) <= width, "no sideways scroll");
  const over = await ev<number>(`(() => {
    const bar = document.querySelector(".pb-reader-bar"), r = bar.getBoundingClientRect();
    return [...bar.querySelectorAll("*")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > r.right + 0.5).length;
  })()`);
  assert.equal(over, 0, "the bar's parts inside it");
};

for (const theme of ["light", "dark"]) {
  test(`wide, ${theme}: the contents, the page, On this page; the lockup in Funnel Display`, options, async () => {
    await open(1280, `theme=${theme}`);
    const contents = (await box(".pb-reader-contents"))!,
      bay = (await box(".pb-reader-row > .bay"))!,
      outline = (await box(".pb-reader-onpage"))!;
    assert.equal(contents.w, 272);
    assert.equal(outline.w, 208);
    assert.ok(contents.x + contents.w <= bay.x && bay.x + bay.w <= outline.x, "side by side, none over another");
    assert.ok(bay.w >= 360);
    assert.match(
      await ev<string>('getComputedStyle(document.querySelector(".pb-reader-bar .wm")).fontFamily'),
      /Funnel Display/,
    );
    assert.match(
      await ev<string>('getComputedStyle(document.querySelector(".pb-reader-bar .ws-well")).fontFamily'),
      /Schibsted/,
    );
    assert.equal(
      await ev<string>('document.querySelector(".pb-reader-foot").textContent'),
      "stations/wiring.mdpage 9 of 17",
    );
    await fitsWidth(1280);
    await shoot(`reader-1280-${theme}`);
    // the page scrolled to its end: On this page marks the last heading
    await ev(
      '(() => { const b = document.querySelector(".pb-reader-body"); b.scrollTop = b.scrollHeight; return true; })()',
    );
    await page.until(
      'document.querySelector(".pb-reader-outline [aria-current]")?.textContent === "Checking it by hand"',
    );
    assert.equal(
      await ev<string>('document.querySelector(".pb-reader-outline [aria-current]").textContent'),
      "Checking it by hand",
    );
    await shoot(`reader-1280-${theme}-end`);
  });

  test(`480 px, ${theme}: the slim bar, Ctrl B over the page, a page chosen folds it`, options, async () => {
    await open(480, `theme=${theme}`);
    assert.ok(await has(".pb-reader-contents", "hidden"), "folded to its slim bar");
    assert.equal((await box(".pb-reader-contents"))!.w, 38);
    assert.equal(await box(".pb-reader-onpage"), null, "On this page goes");
    assert.match(await ev<string>('document.querySelector(".pb-reader-bar").dataset.fit ?? ""'), /icons/);
    await fitsWidth(480);
    await shoot(`reader-480-${theme}`);
    await page.key("b", MOD);
    await page.settle();
    assert.ok(await has(".pb-reader-contents", "overlay"), "over the page");
    const card = (await box(".pb-reader-contents > .panel-inner"))!;
    assert.ok(card.w >= 160 && card.x + card.w <= 480, "inside the window");
    await shoot(`reader-480-${theme}-contents`);
    await clickOn(".pb-reader-toc .nm", "Placing blocks");
    assert.equal(await ev<string>("window.reader.page"), "stations/placing");
    assert.ok(!(await has(".pb-reader-contents", "overlay")), "folded again");
    assert.equal(
      await ev<string>('document.querySelector(".pb-reader-foot").textContent'),
      "stations/placing.mdpage 8 of 17",
    );
  });
}

test("the hub's own bar, and Other pages hidden", options, async () => {
  await open(1280, "bar=hub&other=hidden");
  assert.equal(await ev<string>('document.querySelector(".pb-reader-bar .wm").textContent'), "Simplicial user guide");
  assert.equal(await box(".pb-reader-bar .ws-well"), null);
  assert.equal(await box(".pb-reader-other"), null);
  await shoot("reader-1280-hub");
  await open(480, "bar=hub&theme=dark");
  await fitsWidth(480);
  assert.ok(await box(".pb-reader-bar .wm"), "the hub's name stays in the narrow bar");
  await shoot("reader-480-hub-dark");
});

// a hub's own colour and links: the page is Malachite's, green; the reader's parts take the hub's accent
const ACCENTS = {
  vermilion: ["rgb(139, 75, 49)", "rgb(243, 183, 139)"],
  blue: ["rgb(67, 96, 153)", "rgb(171, 198, 237)"],
  purple: ["rgb(103, 84, 146)", "rgb(205, 187, 246)"],
  green: ["rgb(57, 103, 89)", "rgb(153, 208, 186)"],
  slate: ["rgb(56, 56, 61)", "rgb(201, 201, 206)"],
};
for (const [i, theme] of ["light", "dark"].entries())
  test(`the hub's accent and links, ${theme}: every accent, and the links at 1280 and 390 px`, options, async () => {
    const colour = (sel: string, prop = "color") =>
      ev<string>(`getComputedStyle(document.querySelector(${JSON.stringify(sel)})).getPropertyValue("${prop}")`);
    await open(1280, `bar=hub&theme=${theme}`);
    const plain = await page.shot();
    assert.equal(await colour(".pb-reader-pn b"), ACCENTS.green[i], "without one, the page's green");
    await open(1280, `bar=hub&theme=${theme}&accent=green`);
    assert.equal(await page.shot(), plain, "green asked for is the page as it was, pixel for pixel");
    for (const [accent, shades] of Object.entries(ACCENTS)) {
      await open(1280, `bar=hub&links&theme=${theme}&accent=${accent}`);
      assert.equal(await colour(".pb-reader-pn b"), shades[i], `${accent}: next and previous`);
      assert.equal(await colour(".pb-reader-doc a"), shades[i], `${accent}: a link of the page`);
      await shoot(`accent-1280-${theme}-${accent}`);
    }
    const right = async () => {
      const [contents, ...links] = await ev<number[][]>(
        `[...document.querySelectorAll(".pb-reader-contents-key, .pb-reader-link")].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.right, r.width, r.height]; })`,
      );
      assert.equal(links.length, 2);
      assert.ok(links[0][0] >= contents[1] && links[1][0] >= links[0][1], "after Contents, side by side");
      return links;
    };
    await right();
    await open(390, `bar=hub&links&theme=${theme}&accent=purple`);
    await fitsWidth(390);
    for (const [, , w, h] of await right()) assert.ok(w >= 24 && h >= 24, "a link is a key to press on a phone too");
    await shoot(`links-390-${theme}`);
    // the docs site's bar holds the guides and the version too
    await open(390, `docs&links&theme=${theme}&accent=purple`);
    await fitsWidth(390);
    await right();
  });

test("a link's title is its hint: the kit's tooltip in a bar of icons", options, async () => {
  await open(390, "bar=hub&links");
  const b = (await box(".pb-reader-link:last-child"))!;
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: b.x + b.w / 2, y: b.y + b.h / 2 });
  assert.ok(await page.until('document.querySelector(".bar-tip")?.textContent === "Simplicial on GitHub"'));
});

// the path above the page at a phone's width: the first parts go, "…" in their place, and the page's name stays whole
for (const theme of ["light", "dark"])
  test(`the path, ${theme}: at 390 px its first parts go, and the page's name stays whole`, options, async () => {
    const trail = () =>
      ev<{ shown: string; before: string; over: boolean }>(`(() => {
        const t = document.querySelector(".pb-reader-trail");
        return { shown: t.innerText, before: getComputedStyle(t, "::before").content, over: t.scrollWidth > t.clientWidth };
      })()`);
    const whole = { shown: "Simplicial user guide / Stations / Wiring a station", before: "none", over: false };
    await open(390, `theme=${theme}`);
    assert.deepEqual(await trail(), { shown: "Wiring a station", before: '"… / "', over: false });
    await shoot(`reader-path-390-${theme}`);
    // wider, without loading again: the chapters come back, the nearest first
    await page.resize(480, HEIGHT);
    await page.until('document.querySelector(".pb-reader-trail").innerText === "Stations / Wiring a station"');
    assert.equal((await trail()).before, '"… / "');
    await page.resize(1280, HEIGHT);
    // the first frame this wide fits the path again, then On this page comes and the contents slide out: the whole path,
    // and still so once nothing moves (not `!dataset.cut`: the mark's value is "", so that holds with the mark there too)
    await page.until(`document.querySelector(".pb-reader-trail").innerText === ${JSON.stringify(whole.shown)}`);
    await page.settle();
    assert.deepEqual(await trail(), whole);
    // a name longer than the line by itself: only then is it cut, at its end
    await open(390, `theme=${theme}`);
    await ev(
      `(document.querySelector(".pb-reader-trail b").textContent = "Wiring a station with more blocks than a phone can name", true)`,
    );
    await page.resize(389, HEIGHT);
    await page.settle(); // the name alone overflows at once: read after the fit at the new width, not on that
    const long = await trail();
    assert.equal(long.over, true);
    assert.equal(long.before, '"… / "');
    assert.ok(long.shown.startsWith("Wiring a station with"), "its start is what is read");
  });

// group captions in the contents (paperboat-ui#417): over the first row of a group, no link, no stop of the keys
test(
  "the contents: a group's caption over its first row, named for a screen reader, no stop of Tab",
  options,
  async () => {
    await open(1280, "groups");
    const groups = await ev<{ label: string; first: string; role: string | null; focusable: boolean }[]>(`(() =>
    [...document.querySelectorAll(".pb-reader-toc .pb-reader-group")].map((g) => {
      const cap = g.querySelector(".pb-reader-caption");
      return { label: document.getElementById(g.getAttribute("aria-labelledby")).textContent, first: g.querySelector(".nm").textContent,
        role: g.getAttribute("role"), focusable: cap.tabIndex >= 0 || !!cap.querySelector("a, button") };
    }))()`);
    assert.deepEqual(
      groups.map((g) => [g.label, g.first, g.role, g.focusable]),
      [
        ["Start here", "Getting started", "group", false],
        ["Reference", "Toolkits", "group", false],
      ],
    );
    const caption = (await box(".pb-reader-caption"))!,
      row = (await box(".pb-reader-group .file-row"))!;
    assert.ok(caption.y + caption.h <= row.y + 1, "the caption is over the first row");
    // Stations, between the two groups, is in the first one: its row follows Getting started's, inside the group
    assert.equal(
      await ev<number>(
        `document.querySelectorAll(".pb-reader-group")[0].querySelectorAll(":scope > div[role=none]").length`,
      ),
      2,
    );
    assert.equal(
      await ev<number>(`document.querySelectorAll(".pb-reader-caption").length`),
      2,
      "none for the rows that have no group",
    );
    await open(1280);
    assert.equal(await ev<number>(`document.querySelectorAll(".pb-reader-caption").length`), 0, "no group, no caption");
    await open(1280, "groups&theme=dark");
    await shoot("reader-groups-dark");
    await open(1280, "groups");
    await shoot("reader-groups-light");
  },
);

// On this page hidden (paperboat-ui; malachite#440): the app's default, its slim bar to show it, the choice kept
test(
  "On this page: hidden by the app's default, shown from its slim bar, hidden again, the choice kept",
  options,
  async () => {
    await ev("localStorage.removeItem('pb-demo-outline')");
    await open(1280, "outline=hidden");
    const slim = await box(".pb-reader-onpage .panel-slim");
    assert.ok(slim && slim.w < 60, "hidden: its slim bar stays at the right");
    assert.ok(await has(".pb-reader-onpage", "hidden"), "the headings are put away");
    await shoot("reader-outline-hidden-light");
    // the whole slim bar shows it
    await clickOn(".pb-reader-onpage .panel-slim");
    assert.equal(await has(".pb-reader-onpage", "hidden"), false, "shown from the slim bar");
    assert.equal((await box(".pb-reader-onpage"))!.w, 208);
    // the choice is kept, and wins over the default, on the next page too
    await open(1280, "outline=hidden");
    assert.equal(await has(".pb-reader-onpage", "hidden"), false, "the viewer's choice wins over the default");
    // its hide key puts it away again, and that is kept
    await ev(`document.querySelector(".pb-reader-onpage [aria-label='Hide On this page']").click()`);
    await page.settle();
    assert.ok(await has(".pb-reader-onpage", "hidden"), "its hide key puts it away");
    await open(1280);
    assert.ok(await has(".pb-reader-onpage", "hidden"), "hidden stays hidden, though the app's default is shown");
    await shoot("reader-outline-hidden-kept");
    // narrow keeps today's behaviour: On this page is gone at 480 px either way
    await open(480, "outline=hidden");
    assert.equal(await box(".pb-reader-onpage"), null);
    await ev("localStorage.removeItem('pb-demo-outline')");
    await open(1280);
    assert.equal(await has(".pb-reader-onpage", "hidden"), false, "the default again: shown");
  },
);

// the docs site (paperboat-ui#330; the approved mockup malachite-reader-docs-3fa5, option B): the guides' key (the
// lockup) and the version key in the reader's own bar, the Unreleased line on a next build, search across guides
const text = (sel: string) => ev<string>(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? ""`);
const typeIn = async (s: string) => {
  for (const c of s) await page.key(c);
  await page.settle();
};
for (const theme of ["light", "dark"]) {
  test(
    `the docs site, wide, ${theme}: versions, the Unreleased line, guides, search across guides`,
    options,
    async () => {
      await open(1280, `docs&version=next&theme=${theme}`);
      assert.equal(await text(".pb-reader-bar .pb-reader-version .pick-label"), "next");
      assert.match(await text(".pb-reader-unreleased"), /Unreleased\. These docs follow Simplicial's main branch/);
      assert.match(await text(".pb-reader-foot"), /next · page 9 of 17/);
      const bar = (await box(".pb-reader-bar"))!,
        line = (await box(".pb-reader-unreleased"))!,
        row = (await box(".pb-reader-row"))!;
      assert.ok(line.y >= bar.y + bar.h && line.y + line.h <= row.y, "under the bar, over the row");
      // the line is an opened example's: the same surface, line and radius
      const look = (sel: string) =>
        ev<string>(
          `(() => { const s = getComputedStyle(document.querySelector(${JSON.stringify(sel)})); return [s.backgroundColor, s.borderTopColor, s.borderTopLeftRadius, s.fontSize].join(" "); })()`,
        );
      await ev(
        `(() => { const d = document.createElement("div"); d.className = "example-banner"; d.id = "ex"; document.body.appendChild(d); return true; })()`,
      );
      assert.equal(await look(".pb-reader-unreleased"), await look("#ex"));
      await ev('(document.getElementById("ex").remove(), true)');
      await fitsWidth(1280);
      await shoot(`docs-1280-${theme}-next`);
      // the versions: next, the releases, an older site; picking the newest leaves the Unreleased line
      await clickOn(".pb-reader-version");
      const items = await ev<string[]>(
        '[...document.querySelectorAll(".pick-menu .menu-item")].map((e) => e.textContent)',
      );
      assert.deepEqual(items, ["nextunreleased", "0.4.0newest", "0.3.2", "0.3.1older site"]);
      assert.match(await text(".pick-menu .menu-group"), /Simplicial docs/i);
      await shoot(`docs-1280-${theme}-versions`);
      await clickOn(".pick-menu .menu-item", "0.4.0newest");
      assert.equal(await ev<string>("window.reader.version"), "0.4.0");
      assert.equal(await box(".pb-reader-unreleased"), null);
      // the guides: the lockup opens them, each with its mark and version
      await clickOn(".pb-reader-guides");
      const guides = await ev<string[]>(
        '[...document.querySelectorAll(".pick-menu .menu-item")].map((e) => e.textContent)',
      );
      assert.deepEqual(guides.slice(0, 6), [
        "Paperboat0.3.0",
        "Malachite1.0.0",
        "Julix0.3.0",
        "Articula0.2.1",
        "Simplicial0.4.0",
        "Developers' guidenext",
      ]);
      assert.equal(await ev<number>('document.querySelectorAll(".pick-menu .menu-item .app-mark").length'), 6);
      await shoot(`docs-1280-${theme}-guides`);
      await clickOn(".pick-menu .menu-item", "Julix0.3.0");
      assert.equal(await ev<string>("window.reader.guide"), "julix");
      // search across guides: this guide's results first, then the others' by guide
      await clickOn(".pb-reader-search");
      await typeIn("wir");
      const heads = await ev<string[]>('[...document.querySelectorAll(".search-group")].map((e) => e.textContent)');
      assert.deepEqual(heads, [
        "Simplicial · Pages0.4.0",
        "Simplicial · In the text0.4.0",
        "Paperboat0.3.0",
        "Malachite1.0.0",
        "Julix0.3.0",
        "Developers' guidenext",
      ]);
      await shoot(`docs-1280-${theme}-search`);
      await page.key("Tab");
      await page.settle();
      const mine = await ev<string[]>('[...document.querySelectorAll(".search-group")].map((e) => e.textContent)');
      assert.deepEqual(mine, ["Simplicial · Pages0.4.0", "Simplicial · In the text0.4.0"]);
      await shoot(`docs-1280-${theme}-search-this`);
      await page.key("Escape");
    },
  );

  test(`the docs site, 480 px, ${theme}: the lockup, the version key and the line fit`, options, async () => {
    await open(480, `docs&version=next&theme=${theme}`);
    await fitsWidth(480);
    assert.ok(await box(".pb-reader-bar .pb-reader-version"), "the version key stays");
    assert.ok(await box(".pb-reader-unreleased"));
    await shoot(`docs-480-${theme}-next`);
    await clickOn(".pb-reader-guides");
    const menu = (await box(".pick-menu"))!;
    assert.ok(menu.x >= 0 && menu.x + menu.w <= 480, "the menu inside the window");
    await shoot(`docs-480-${theme}-guides`);
    await page.key("Escape");
    await clickOn(".pb-reader-search");
    await typeIn("wir");
    const sb = (await box(".search-box"))!;
    assert.ok(sb.x >= 0 && sb.x + sb.w <= 480, "the search inside the window");
    await shoot(`docs-480-${theme}-search`);
  });
}
