import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

// The marks of the others on a shared canvas, in Chromium (canvasPeers.page.tsx): each stands on what it marks at any
// pan and zoom, keeps its size on screen, and takes no pointer. PEER_SHOTS=<dir> saves the pictures, light and dark.
// Skipped where no Chromium is installed.

let page: Chromium, url: string;
const options = { skip: NO_CHROMIUM, timeout: 120_000 };
before(async () => {
  if (NO_CHROMIUM) return;
  page = await openChromium("canvas-peers", { width: 600, height: 400 });
  url = await page.bundle("test/canvas/canvasPeers.page.tsx");
});
after(() => page?.close());

type Box = { x: number; y: number; width: number; height: number };
const ev = <T>(expression: string) => page.ev<T>(expression);
const box = (selector: string) =>
  ev<Box>(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`);
const count = (selector: string) => ev<number>(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= 1, `${what}: ${a}, not ${b}`);
const open = async (theme: string) => {
  await page.resize(600, 400);
  await page.navigate(`${url}?theme=${theme}`);
  assert.ok(await page.until('!!document.querySelector(".pb-peer-wire path")'), "the selected wire is marked");
  await ev("document.fonts.ready.then(() => true)");
  await sleep(300);
};
const view = async (x: number, y: number, zoom: number) => {
  await ev(`view(${x}, ${y}, ${zoom})`);
  await sleep(300); // and the pointer's glide
};
const mouse = async (x: number, y: number) => {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, pointerType: "mouse" });
  await sleep(100);
};

test("the marks stand on what they mark at any pan and zoom, and keep their size", options, async () => {
  await open("light");
  for (const [x, y, zoom] of [
    [0, 0, 1],
    [-90, -60, 2],
    [120, 80, 0.5],
  ]) {
    await view(x, y, zoom);
    const block = await box('.react-flow__node[data-id="arm"]');
    const outline = await box('.pb-peer-selection[data-block="arm"]');
    for (const side of ["x", "y", "width", "height"] as const) near(outline[side], block[side], `${side} at ${zoom}`);
    const pane = await box(".react-flow");
    const dot = await box(".pb-peer-pointer");
    near(dot.x, pane.x + x + 168 * zoom, `pointer x at ${zoom}`);
    near(dot.y, pane.y + y + 132 * zoom, `pointer y at ${zoom}`);
    near(dot.width, 9, `pointer size at ${zoom}`);
    assert.equal(
      await ev('document.querySelector(".pb-peer-wire path").getAttribute("d")'),
      await ev('document.querySelector(".react-flow__edge[data-id=shaft] .react-flow__edge-path").getAttribute("d")'),
    );
  }
});

test("the marks follow a block that moves, and the wire with it", options, async () => {
  await open("light");
  const before = await ev<string>('document.querySelector(".pb-peer-wire path").getAttribute("d")');
  await ev("move(200, 40)");
  await sleep(300);
  const block = await box('.react-flow__node[data-id="arm"]');
  const outline = await box('.pb-peer-selection[data-block="arm"]');
  near(outline.x, block.x, "x after the move");
  near(outline.y, block.y, "y after the move");
  const after = await ev<string>('document.querySelector(".pb-peer-wire path").getAttribute("d")');
  assert.notEqual(after, before);
  assert.equal(
    after,
    await ev('document.querySelector(".react-flow__edge[data-id=shaft] .react-flow__edge-path").getAttribute("d")'),
  );
});

test("the marks take no pointer, say who is there, and go when nobody is", options, async () => {
  await open("light");
  const block = await box('.react-flow__node[data-id="arm"]');
  const under = `document.elementFromPoint(${block.x + block.width / 2}, ${block.y + block.height / 2})`;
  assert.equal(await ev(`${under}.closest(".react-flow__node")?.dataset.id`), "arm");
  assert.equal(
    await ev('[...document.querySelectorAll(".pb-peer-pointer")].map((p) => p.textContent).join()'),
    "Ada,Grace",
  );
  assert.equal(await count(".pb-peer-selection"), 1); // what isn't drawn has no outline
  await ev("others(false)");
  await sleep(100);
  assert.equal(await count(".pb-peer"), 0);
});

test("your own pointer is told in canvas coordinates, and not at all once it has left", options, async () => {
  await open("light");
  await view(40, 30, 2);
  const pane = await box(".react-flow");
  await mouse(pane.x + 240, pane.y + 130);
  assert.deepEqual(await ev("pointer()"), [100, 50]);
  await mouse(pane.x + pane.width + 10, pane.y + 130);
  assert.equal(await ev("pointer()"), null);
});

test("the pictures, light and dark", options, async () => {
  for (const theme of ["light", "dark"]) {
    await open(theme);
    page.save("PEER_SHOTS", `canvas-peers-${theme}`, await page.shot());
  }
});
