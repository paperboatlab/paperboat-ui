import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// FlowPreview in Chromium (demo/flow.tsx): a drag over a flow zoomed past its box scrolls the drawing with the pointer,
// also where CSS zoom shows the page larger or smaller (the interface scale of a browser tab, a Board's page).

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("flow-preview", { width: 1280, height: 900 });
  url = await page.bundle("demo/flow.tsx");
});
after(() => page?.close());

const ev = <T>(e: string) => page.ev<T>(e);
const mouse = (type: string, x: number, y: number, buttons = 0) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    buttons,
    button: type === "mouseMoved" && !buttons ? "none" : "left",
    clickCount: 1,
  });

test("a dragged flow moves as far as the pointer does, at any zoom of the page", options, async () => {
  for (const zoom of [1, 1.5, 0.75]) {
    await page.navigate(url);
    await page.until(`!!document.querySelector(".fp-block")`);
    await ev(`(document.documentElement.style.zoom = "${zoom}", true)`);
    await page.settle();
    for (let i = 0; i < 6; i++) await ev(`document.querySelector('.fp-wrap [aria-label="Zoom in"]').click()`);
    await page.settle();
    const box = await ev<{ x: number; y: number; w: number; h: number }>(`(() => {
      const c = document.querySelector(".fp-canvas"), r = c.getBoundingClientRect();
      c.scrollLeft = 200;
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    })()`);
    const at = () => ev<number>(`document.querySelector(".fp-block").getBoundingClientRect().x`);
    const from = await at();
    const x = box.x + box.w * 0.8,
      y = box.y + box.h * 0.9;
    await mouse("mouseMoved", x, y);
    await mouse("mousePressed", x, y, 1);
    await mouse("mouseMoved", x - 30, y, 1);
    await mouse("mouseMoved", x - 60, y, 1);
    await mouse("mouseReleased", x - 60, y);
    const moved = (await at()) - from;
    assert.ok(Math.abs(moved + 60) <= 1.5, `at ${zoom} the drawing moved ${moved} px for -60 px of pointer`);
  }
});
