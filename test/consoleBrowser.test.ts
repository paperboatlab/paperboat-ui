import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// The Console's lines in Chromium (console.page.tsx): on the black screen in a Board's frame as in its window, light and
// dark, so every word, block chip, number and copy key reads at 4.5:1 (simplicial#406: the chip was 1.07:1 on a Board).
// CONSOLE_SHOTS=<dir> saves the screenshots.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("console", { width: 900, height: 640 });
  url = await page.bundle("test/console.page.tsx", { body: "margin:0" });
});
after(() => page?.close());

// each part's text against what is painted behind it (WCAG 2's ratio)
const RATIOS = `(() => {
  const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (c) => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = c; paint.fillRect(0, 0, 1, 1);
    const d = paint.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (top, under) => under.map((v, i) => top[i] * top[3] + v * (1 - top[3]));
  const behind = (e) => e ? over(rgba(getComputedStyle(e).backgroundColor), behind(e.parentElement)) : [255, 255, 255];
  const lum = (c) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (e, pseudo) => { const under = behind(e);
    const a = lum(over(rgba(getComputedStyle(e, pseudo).color), under)), b = lum(under);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  return [".logs li", ".log-node", ".logs .log-copy", ".logs li::marker"].flatMap((sel) => {
    const [at, pseudo] = sel.split(/(?=::)/);
    return [...document.querySelectorAll(at)].map((e) => [sel + " " + e.textContent.slice(0, 30), ratio(e, pseudo)]);
  });
})()`;

for (const where of ["frame", "window"]) {
  test(`the Console's lines read in both themes: ${where}`, options, async () => {
    for (const theme of ["light", "dark"]) {
      await page.navigate(`${url}?theme=${theme}${where === "window" ? "&window" : ""}`);
      await page.until('!!document.querySelector(".log-node")');
      await page.settle();
      const ratios = await page.ev<[string, number][]>(RATIOS);
      assert.equal(ratios.length, 10, `${theme}: three lines, a chip, three copy keys and three numbers`);
      for (const [part, r] of ratios) assert.ok(r >= 4.5, `${theme} ${part}: ${r.toFixed(2)}:1`);
      page.save("CONSOLE_SHOTS", `console-${where}-${theme}`, await page.shot());
    }
  });
}

test("in a Board's frame the screen keeps the frame's rounded corners", options, async () => {
  await page.navigate(url);
  await page.until('!!document.querySelector(".board-deco-frame .logs")');
  const r = await page.ev<{ frame: string; screen: string; fits: boolean }>(`(() => {
    const frame = document.querySelector(".board-deco-frame"), screen = frame.querySelector(".logs");
    const a = frame.getBoundingClientRect(), b = screen.getBoundingClientRect();
    return { frame: getComputedStyle(frame).borderRadius, screen: getComputedStyle(screen).borderRadius,
      fits: a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height };
  })()`);
  assert.notEqual(r.frame, "0px");
  assert.equal(r.screen, r.frame);
  assert.ok(r.fits, "the screen fills the frame");
});

// Scrolled up, the Console stays where the reader is (paperboat-ui#1030): it went to its end at every new line.
test("it follows its end while it is there; scrolled up it stays and says there is more", options, async () => {
  await page.navigate(`${url}?follow`);
  await page.until('!!document.querySelector(".logs li")');
  await page.settle();
  const at = () =>
    page.ev<{ gap: number; top: number; key: boolean; first: string }>(`(() => {
      const box = document.querySelector(".logs"), view = box.getBoundingClientRect();
      const li = [...box.querySelectorAll("li")].find((e) => e.getBoundingClientRect().bottom > view.top + 1);
      return { gap: box.scrollHeight - box.scrollTop - box.clientHeight, top: box.scrollTop,
        key: !!document.querySelector(".pb-more-below"), first: li?.firstChild.textContent ?? "" };
    })()`);
  const then = async (js: string) => {
    await page.ev(js);
    await page.settle();
    return at();
  };
  let now = await at();
  assert.ok(now.gap < 1, "it opens at its end");
  now = await then("add(3)");
  assert.ok(now.gap < 1, "at its end it follows");
  assert.equal(now.key, false);
  now = await then('document.getElementById("place").style.height = "150px"');
  assert.ok(now.gap < 1, "a lower window keeps the end in view");

  now = await then('document.querySelector(".logs").scrollTop = 200');
  assert.equal(now.key, false, "scrolled up, nothing new: no key");
  const read = now.first;
  now = await then("add(2)");
  assert.equal(now.top, 200, "it stays where it was");
  assert.equal(now.first, read);
  assert.equal(now.key, true, "and says that there is more below");
  page.save("CONSOLE_SHOTS", "console-more-below", await page.shot());

  // only the last 35 kept: the lines above the reader go, the reader's line stays in place
  now = await then("add(1, 35)");
  now = await then("add(2, 35)");
  assert.equal(now.first, read, "the text doesn't move up under the reader's eyes");

  now = await then('document.querySelector(".pb-more-below").click()');
  assert.ok(now.gap < 1, "the key goes to the end");
  assert.equal(now.key, false);
  now = await then("add(5, 35)");
  assert.ok(now.gap < 1, "and it follows again, also while lines are dropped");

  await then('document.querySelector(".logs").scrollTop = 0');
  now = await then("add(1, 35)");
  assert.equal(now.key, true);
  now = await then("empty()");
  assert.equal(now.key, false, "an emptied log has nothing below");
  now = await then("add(30)");
  assert.ok(now.gap < 1, "and is followed again");
});
