// The view cube of a narrow SceneView in Chromium (sceneView.page.tsx): the compact one, so that it doesn't stand over
// the scene on a phone; it follows the view's width, and Home still leads to the opening view. Skipped where no Chromium
// is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

// a headless Chromium has no mouse, so it says `hover: none`: these switches give it one
const MOUSE = "--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4";
const ARGS = ["--allow-file-access-from-files", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];

test("a narrow 3D view has the small view cube", { skip: NO_CHROMIUM, timeout: 120_000 }, async () => {
  const chrome = await openChromium("scene-narrow", { width: 900, height: 600, args: [...ARGS, MOUSE] });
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

    // in so narrow a view the Home key would lie on the drawing: it shows only with the pointer or the focus at the cube
    const house = (opacity: string) =>
      chrome.until(`getComputedStyle(document.querySelector(".view-cube-home")).opacity ${opacity}`);
    const over = (x: number, y: number) => chrome.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    assert.ok(await house(`=== "0"`), "out of sight at rest");
    const [x, y] = await ev<number[]>(
      `(() => { const r = document.querySelector(".view-cube").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`,
    );
    await over(x!, y!);
    assert.ok(await house(`=== "1"`), "with the pointer at the cube");
    await over(20, 400);
    assert.ok(await house(`=== "0"`), "and gone with it");
    await ev(`document.querySelector(".view-cube-home").focus(), null`);
    assert.ok(await house(`!== "0"`), "with the focus");
    await ev(`document.activeElement.blur(), null`);
    await ev(`document.querySelector(".view-cube-home").click(), null`);
    await sleep(500);
    for (const [i, v] of (await eye()).entries()) assert.ok(Math.abs(v - [2, 4, 8][i]!) < 1e-3, `Home: ${v}`);

    await widen(800);
    assert.deepEqual(await cube(), [96]);
    assert.equal(await ev(`document.querySelectorAll(".view-cube-home").length`), 1);
    assert.ok(await house(`=== "1"`), "there is room for it");
    assert.deepEqual(await ev("window.errors"), []);
  } finally {
    await chrome.close();
  }
});

test("on a touch screen a narrow 3D view keeps its Home key in sight", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("scene-narrow-touch", { width: 340, height: 600, args: ARGS });
  try {
    await chrome.navigate(await chrome.bundle("test/stage/sceneView.page.tsx"));
    assert.ok(await chrome.until(`!!document.querySelector(".view-cube-home")`), "the scene");
    await sleep(500);
    assert.equal(await chrome.ev(`matchMedia("(hover: none)").matches`), true);
    assert.notEqual(await chrome.ev(`getComputedStyle(document.querySelector(".view-cube-home")).opacity`), "0");
  } finally {
    await chrome.close();
  }
});
