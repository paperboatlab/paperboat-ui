// The right button over a SceneView in Chromium (sceneView.page.tsx): what stands round the scene is asked for its menu
// once, when the button comes up where it went down; a drag moves the view and asks for none. And, without a browser,
// the order Windows sends the events in. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { menuOnClick } from "../../src/stage/scene/menuClick.ts";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("a right click asks for the menu as the button comes up; a right drag moves the view and doesn't", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("scene-menu", {
    width: 900,
    height: 600,
    args: ["--allow-file-access-from-files", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const { ev } = chrome;
  try {
    await chrome.navigate(await chrome.bundle("test/stage/sceneView.page.tsx"));
    assert.ok(await chrome.until(`!!document.querySelector(".scene canvas")`), "the scene");
    await sleep(300);
    // the app's own menu, as it opens one round a scene
    await ev(`window.menus = [], document.querySelector("#root > div").addEventListener("contextmenu", (e) => {
      window.menus.push([e.clientX, e.clientY]);
    }), null`);
    const menus = () => ev<number[][]>("window.menus");
    const moved = () => ev<number>("window.cameras.length");
    const right = (type: string, x: number, y: number) =>
      chrome.send("Input.dispatchMouseEvent", { type, x, y, button: "right", buttons: 2, clickCount: 1 });

    await right("mousePressed", 300, 200);
    assert.deepEqual(await menus(), [], "not yet: a drag may follow");
    await right("mouseReleased", 302, 201);
    assert.deepEqual(await menus(), [[302, 201]], "once, where the button came up");
    assert.equal(await moved(), 0);

    await right("mousePressed", 300, 200);
    for (const x of [320, 340, 300]) await right("mouseMoved", x, 200);
    await right("mouseReleased", 300, 200);
    await sleep(100);
    assert.equal((await menus()).length, 1, "a drag, though it ends where it began");
    assert.ok((await moved()) > 0, "it moved the view");

    await right("mousePressed", 500, 300);
    await right("mouseReleased", 500, 300);
    assert.deepEqual((await menus()).at(-1), [500, 300], "and the next click asks again");
    assert.equal((await menus()).length, 2);
    assert.deepEqual(await ev("window.errors"), []);
  } finally {
    await chrome.close();
  }
});

test("Windows, which sends the event after the button came up, and the menu key", () => {
  const heard: Record<string, (e: object) => void> = {};
  const canvas = {
    addEventListener: (type: string, f: (e: object) => void) => (heard[type] = f),
    removeEventListener: () => {},
    dispatchEvent: () => assert.fail("nothing to send again"),
  };
  menuOnClick(canvas as unknown as HTMLElement);
  const at = (type: string, x: number, more = {}) =>
    heard[type]!({ clientX: x, clientY: 0, pointerType: "mouse", ...more });
  /** Whether the event goes on to the app. */
  const menu = (button: number) => {
    let through = true;
    at("contextmenu", 0, {
      isTrusted: true,
      button,
      preventDefault: () => {},
      stopImmediatePropagation: () => (through = false),
    });
    return through;
  };
  at("pointerdown", 0);
  at("pointerup", 2);
  assert.equal(menu(2), true, "a click");
  at("pointerdown", 0);
  at("pointermove", 40);
  at("pointerup", 40);
  assert.equal(menu(0), true, "the menu key, after a drag");
  assert.equal(menu(2), false, "the drag");
  at("pointerdown", 0, { pointerType: "touch" });
  assert.equal(menu(0), true, "a finger held still");
});
