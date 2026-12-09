// Malachite reader's frame in Chromium (demo/reader.tsx, the mockup's guide; paperboat-ui#300). Wide (1280 px): the
// contents docked at 272 px, the page in the bay, On this page at the right, the lockup in Funnel Display; scrolling the
// page moves On this page's mark. At 480 px: the contents a slim bar, On this page gone, the bar fitted to its icons,
// nothing wider than the window; Ctrl B lays the contents over the page, a page chosen there folds them again. Light and
// dark. READER_SHOTS=<dir> saves the screenshots. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { CTRL, type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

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
    await page.key("b", CTRL);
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
