import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium } from "./browser.ts";

// An app's canvas (React Flow, canvas.css) in a browser tab at another interface scale (canvasScale.page.tsx): the
// scale is CSS zoom on the page, which React Flow can't measure through, so the canvas is drawn at the window's own
// pixels and what floats on it at the scale. Wires end on their ports, a block and the canvas move by what the pointer
// moved, the wheel keeps what is under it, and the tools and the bar over a selection are where and as large as the rest.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("canvas-scale", { width: 1200, height: 800 });
  url = await page.bundle("test/canvasScale.page.tsx", { body: "margin:0", root: "position:absolute;inset:0" });
});
after(() => page?.close());

const ev = <T>(e: string) => page.ev<T>(e);
type Box = { x: number; y: number; w: number; h: number };
const box = (selector: string) =>
  ev<Box>(
    `(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
  );
const block = (id: string) => box(`.react-flow__node[data-id="${id}"]`);
const mouse = (type: string, x: number, y: number, buttons = 0) =>
  page.send("Input.dispatchMouseEvent", {
    type,
    x,
    y,
    buttons,
    button: type === "mouseMoved" && !buttons ? "none" : "left",
    clickCount: 1,
  });
async function drag(x: number, y: number) {
  await mouse("mouseMoved", x, y);
  await mouse("mousePressed", x, y, 1);
  for (let i = 1; i <= 4; i++) await mouse("mouseMoved", x + i * 20, y + i * 10, 1);
  await mouse("mouseReleased", x + 80, y + 40);
  await page.settle();
}
/** How far the wire's ends are from the ports they are on, at most. */
const loose = () =>
  ev<number>(`(() => {
    const ports = [...document.querySelectorAll(".react-flow__handle")].map((h) => { const r = h.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    const p = document.querySelector("path.react-flow__edge-path"), m = p.getScreenCTM();
    return Math.max(...[0, p.getTotalLength()].map((l) => { const q = p.getPointAtLength(l), e = [m.a * q.x + m.c * q.y + m.e, m.b * q.x + m.d * q.y + m.f];
      return Math.min(...ports.map((h) => Math.hypot(h[0] - e[0], h[1] - e[1]))); }));
  })()`);
const near = (a: number, b: number, what: string, by = 1.5) =>
  assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);

for (const scale of [0.75, 1, 1.25]) {
  test(`the canvas at an interface scale of ${scale * 100} %`, options, async () => {
    await page.navigate(`${url}?scale=${scale}`);
    await page.until(`!!document.querySelector("path.react-flow__edge-path")`);
    await page.settle();
    const at = `at ${scale * 100} %`;
    // a half handle of a port's width: React Flow ends a wire at the port's edge
    near(await loose(), 3, `${at}, the wire's ends from their ports`);

    const b = await block("b");
    // the bar over the selection: centred over its block, as large as the interface
    const bar = await box(".react-flow__node-toolbar");
    near(bar.x + bar.w / 2, b.x + b.w / 2, `${at}, the bar's middle`);
    assert.ok(bar.y + bar.h < b.y, `${at}, the bar stands over its block`);
    near((await box(".bar-key")).h / scale, await ev<number>(`document.querySelector(".bar-key").offsetHeight`), at);
    // the tools: in the canvas's corner, their keys at the interface scale
    const key = await box(".canvas-tools button");
    const height = await ev<number>(`document.querySelector(".canvas-tools button").offsetHeight`);
    near(key.h, height * scale, `${at}, a tool key's height`);
    near(key.x, 12 * scale, `${at}, the tools from the left`, 2);
    // the overview keeps inside the canvas
    const map = await box(".react-flow__minimap"),
      canvas = await box(".react-flow");
    assert.ok(map.x >= canvas.x && map.x + map.w <= canvas.x + canvas.w + 0.5, `${at}, the overview is inside`);

    // the wheel: what is under the pointer stays under it
    const a = await block("a");
    const spot = [a.x + a.w / 2, a.y + a.h / 2];
    await page.send("Input.dispatchMouseEvent", {
      type: "mouseWheel",
      x: spot[0],
      y: spot[1],
      deltaX: 0,
      deltaY: -120,
    });
    await page.settle();
    const zoomed = await block("a");
    near(zoomed.x + zoomed.w / 2, spot[0], `${at}, under the wheel, across`);
    near(zoomed.y + zoomed.h / 2, spot[1], `${at}, under the wheel, down`);
    // a block and the canvas move by what the pointer moved
    await drag(zoomed.x + zoomed.w / 2, zoomed.y + zoomed.h / 2);
    const moved = await block("a");
    near(moved.x - zoomed.x, 80, `${at}, a block across`);
    near(moved.y - zoomed.y, 40, `${at}, a block down`);
    await drag(canvas.x + canvas.w * 0.55, canvas.y + canvas.h * 0.12);
    const panned = await block("a");
    near(panned.x - moved.x, 80, `${at}, the canvas across`);
    near(panned.y - moved.y, 40, `${at}, the canvas down`);
  });
}
