// The view cube of a narrow SceneView in Chromium (sceneView.page.tsx): the compact one, so that it doesn't stand over
// the scene on a phone; it follows the view's width, and Home still leads to the opening view. Skipped where no Chromium
// is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a narrow 3D view has the small view cube", { skip: NO_CHROMIUM, timeout: 120_000 }, async () => {
  const chrome = await openChromium("scene-narrow", {
    width: 900,
    height: 600,
    args: ["--allow-file-access-from-files", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const { ev } = chrome;
  try {
    await chrome.navigate(await chrome.bundle("test/stage/sceneView.page.tsx"));
    assert.ok(await chrome.until(`!!document.querySelector(".scene canvas")`), "the scene");
    const cube = () =>
      ev<number[]>(`[...document.querySelectorAll(".view-cube")].map((c) => c.getBoundingClientRect().width)`);
    const widen = async (px: number) => {
      await ev(`document.querySelector("#root > div").style.width = "${px}px", null`);
      await sleep(300);
    };
    await sleep(300);
    assert.deepEqual(await cube(), [96]);

    // turned, then narrower than a phone is wide
    const mouse = (type: string, x: number) =>
      chrome.send("Input.dispatchMouseEvent", { type, x, y: 100, button: "left", buttons: 1, clickCount: 1 });
    await mouse("mousePressed", 300);
    await mouse("mouseMoved", 360);
    await mouse("mouseReleased", 360);
    const eye = () => ev<number[]>("window.cameras.at(-1).eye");
    const turned = await eye();
    await widen(340);
    assert.deepEqual(await cube(), [44], "one cube, the small one");
    assert.deepEqual(await eye(), turned, "the camera stays");
    await ev(`document.querySelector(".view-cube-home").click(), null`);
    await sleep(500);
    for (const [i, v] of (await eye()).entries()) assert.ok(Math.abs(v - [2, 4, 8][i]!) < 1e-3, `Home: ${v}`);

    await widen(800);
    assert.deepEqual(await cube(), [96]);
    assert.equal(await ev(`document.querySelectorAll(".view-cube-home").length`), 1);
    assert.deepEqual(await ev("window.errors"), []);
  } finally {
    await chrome.close();
  }
});
