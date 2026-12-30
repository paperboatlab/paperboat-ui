// MeshView in Chromium (meshView.page.tsx): the whole mesh in the frame with its size under it, what it says for a file
// that can't be read or lacks a picture, a wheel and a finger that scroll the page (Ctrl zooms), files drawn only near
// the screen, and a changed file with the camera kept. (meshPaperBrowser.test.ts: on paper.) Skipped where no Chromium
// is installed.
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, test } from "node:test";
import * as esbuild from "esbuild";
import { meshWorker } from "../../src/stage/build.js";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";
import { ARM } from "../fixtures/meshSamples.ts";

let chrome: Chromium;
const options = { skip: NO_CHROMIUM, timeout: 60_000 };
const says = (view: number) => chrome.ev<string>(`document.querySelectorAll(".mesh-view")[${view}].innerText.trim()`);
const pixels = async (view: number) => {
  await sleep(300); // the frame loop, and the controls' own easing
  assert.ok(await chrome.until(`window.picture(${view}).inside > 0`), "drawn");
  return chrome.ev<{ inside: number; edge: number; hash: number }>(`window.picture(${view})`);
};
const drawn = (view: number) => `!!document.querySelectorAll(".mesh-view")[${view}].querySelector("canvas")`;
const scrolled = () => chrome.ev<number>("document.scrollingElement.scrollTop");

if (!NO_CHROMIUM) {
  before(async () => {
    chrome = await openChromium("mesh-view", {
      width: 700,
      height: 600,
      args: ["--allow-file-access-from-files", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });
    await meshWorker({ esbuild, outfile: join(chrome.dir, "mesh-worker.js") });
    await chrome.navigate(await chrome.bundle("test/stage/meshView.page.tsx"));
    assert.ok(
      await chrome.until(`document.querySelectorAll(".mesh-view figcaption")[0]?.innerText.includes("triangles")`),
    );
  });
  after(() => chrome?.close());
}

test("all of the mesh in the frame, its size and what it lacks under it", options, async () => {
  assert.equal(await says(0), `120 × 24 × 6 · ${ARM.triangles} triangles`);
  const { inside, edge } = await pixels(0);
  assert.ok(inside > 3000, `${inside} pixels of it`);
  assert.equal(edge, 0, "none cut off");
  assert.ok(await chrome.until(`document.querySelectorAll(".mesh-view")[1].innerText.includes("triangles")`));
  assert.equal(await says(1), `0.12 × 0.024 × 0.006 · ${ARM.triangles} triangles`, "metres, as the file has it");
});

test("the wheel scrolls the page, and zooms with Ctrl", options, async () => {
  const wheel = (modifiers = 0) =>
    chrome.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 200, y: 200, deltaX: 0, deltaY: -120, modifiers });
  await chrome.ev("document.scrollingElement.scrollTop = 60, null");
  const before = await pixels(0);
  await wheel(2);
  const zoomed = await pixels(0);
  assert.equal(await scrolled(), 60);
  assert.ok(zoomed.inside > before.inside, "nearer");
  await wheel();
  assert.ok(await chrome.until("document.scrollingElement.scrollTop < 60"), "the page moved");
  assert.equal((await pixels(0)).hash, zoomed.hash, "and the mesh didn't");
});

test("files are drawn near the screen only, and drawn again when it comes back", options, async () => {
  assert.equal(await chrome.ev(drawn(19)), false);
  await chrome.ev(`document.querySelectorAll(".mesh-view")[2].scrollIntoView(), null`);
  assert.ok(await chrome.until(`document.querySelectorAll(".mesh-view")[3].innerText.includes("without")`));
  assert.equal(await says(2), "gone.stl isn't there.");
  assert.equal(await says(3), `120 × 24 × 6 · ${ARM.triangles} triangles · without arm.mtl`);
  await chrome.ev(`document.querySelectorAll(".mesh-view")[19].scrollIntoView(), null`);
  assert.ok(await chrome.until(drawn(19)));
  assert.equal(await chrome.ev(drawn(0)), false);
  assert.ok((await chrome.ev<number>(`document.querySelectorAll(".scene").length`)) < 8);
  assert.equal(await says(0), `120 × 24 × 6 · ${ARM.triangles} triangles`, "its size stays");
  await chrome.ev("document.scrollingElement.scrollTop = 0, null");
  assert.ok(await chrome.until(drawn(0)));
  assert.ok((await pixels(0)).inside > 3000);
  assert.equal(await chrome.ev(`window.brought.filter((n) => n === "arm.stl").length`), 1);
});

test("a changed file: the new one, seen from where the person was", options, async () => {
  await chrome.ev(`window.canvas = document.querySelector(".mesh-view canvas"), null`);
  await chrome.ev("window.changed(), null");
  assert.ok(await chrome.until(`document.querySelector(".mesh-view").innerText.includes("30 × 40 × 0 · 1 triangle")`));
  assert.ok(await chrome.ev(`window.canvas === document.querySelector(".mesh-view canvas")`), "the same view");
  assert.ok((await pixels(0)).inside > 1000);
});

test("a finger's swipe up or down scrolls the page, one across turns the mesh", options, async () => {
  const swipe = async (dx: number, dy: number) => {
    const touch = (type: string, step: number) =>
      chrome.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x: 200 + (dx * step) / 10, y: 200 + (dy * step) / 10 }],
      });
    await touch("touchStart", 0);
    for (let step = 1; step <= 10; step++) {
      await touch("touchMove", step);
      await sleep(16);
    }
    await touch("touchEnd", 10);
    await sleep(1200); // the fling is over
  };
  await chrome.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  try {
    await chrome.ev("document.scrollingElement.scrollTop = 0, null");
    assert.ok(await chrome.until(drawn(0)));
    const before = await pixels(0);
    await swipe(0, -120);
    assert.ok(await chrome.until("document.scrollingElement.scrollTop > 60"), "the page moved");
    await chrome.ev("document.scrollingElement.scrollTop = 0, null");
    assert.equal((await pixels(0)).hash, before.hash, "and the mesh didn't");
    await swipe(120, 0);
    assert.notEqual((await pixels(0)).hash, before.hash, "turned");
    assert.equal(await scrolled(), 0);
  } finally {
    await chrome.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  }
});
