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
