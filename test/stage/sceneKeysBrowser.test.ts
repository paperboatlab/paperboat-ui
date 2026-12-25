// SceneView's keys in Chromium (sceneView.page.tsx): Tab brings the focus to the view, with the kit's ring, and so does
// a press on it, without one; an arrow turns it as a drag that way does, + and - zoom; the page gets every other key,
// and all of them with `keys` off. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CTRL, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("the arrow keys turn a 3D view that has the focus, and + and - zoom", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("scene-keys", {
    width: 900,
    height: 600,
    args: ["--allow-file-access-from-files", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const { ev, key } = chrome;
  try {
    await chrome.navigate(await chrome.bundle("test/stage/sceneView.page.tsx"));
    assert.ok(await chrome.until(`!!document.querySelector(".scene canvas")`), "the scene");
    await sleep(300);
    await ev(`window.heard = [], addEventListener("keydown", (e) => window.heard.push(e.key)), null`);
    const heard = () => ev<string[]>("window.heard.splice(0)");
    /** Round (degrees, from above), up from the floor (degrees), and away: where the camera is. */
    const look = () =>
      ev<[number, number, number]>(`(() => {
        const [x, y, z] = window.cameras.at(-1)?.eye ?? [2, 4, 8], away = Math.hypot(x, y, z);
        return [Math.atan2(x, z) * 180 / Math.PI, Math.asin(y / away) * 180 / Math.PI, away];
      })()`);
    const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.01, `${what}: ${a}, not ${b}`);
    const ring = () => ev<string>(`getComputedStyle(document.querySelector(".scene")).outlineStyle`);

    await key("ArrowRight");
    assert.deepEqual(await heard(), ["ArrowRight"], "without the focus it is the page's");
    await key("Tab");
    assert.equal(await ev(`document.activeElement.getAttribute("aria-label")`), "3D view");
    assert.equal(await ring(), "solid");
    await heard();

    const [round, up, away] = await look();
    await key("ArrowRight");
    let now = await look();
    near(now[0], round - 5, "the camera goes left, so the scene turns right");
    near(now[1], up, "no higher");
    near(now[2], away, "no nearer");
    await key("ArrowLeft");
    await key("ArrowDown");
    now = await look();
    near(now[0], round, "back");
    near(now[1], up + 5, "seen from higher up");
    await key("ArrowUp");
    await key("+");
    near((await look())[2], away * 0.9, "nearer");
    await key("-");
    near((await look())[2], away, "and back");
    assert.deepEqual(await heard(), [], "the page doesn't get the view's keys");
    await key("f");
    await key("+", CTRL);
    assert.deepEqual(await heard(), ["f", "+"], "nor the view the page's");
    near((await look())[2], away, "Ctrl + is the browser's own zoom");

    // a drag to the right turns it the same way
    const mouse = (type: string, x: number) =>
      chrome.send("Input.dispatchMouseEvent", { type, x, y: 100, button: "left", buttons: 1, clickCount: 1 });
    await ev(
      `document.body.append(document.createElement("input")), document.querySelector("body > input").focus(), null`,
    );
    await mouse("mousePressed", 500);
    assert.deepEqual(await ev(`[":focus", ":focus-visible"].map((s) => document.querySelector(".scene").matches(s))`), [
      true,
      false,
    ]);
    await mouse("mouseMoved", 520);
    await mouse("mouseReleased", 520);
    await sleep(100);
    const dragged = await look();
    assert.ok(dragged[0] < round - 1, `${dragged[0]} after a drag to the right`);
    await key("ArrowRight");
    near((await look())[0], dragged[0] - 5, "the press gave it the focus");
    await heard();

    // an app whose own keys are the arrows
    await ev("window.set({ keys: false })");
    await sleep(100);
    await key("ArrowRight");
    assert.deepEqual(await heard(), ["ArrowRight"]);
    near((await look())[0], dragged[0] - 5, "not turned");

    // a flat view has nothing to turn
    await ev(`document.querySelector(".scene canvas").id = "solid", null`);
    await ev(`window.set({ keys: true, view: { mode: "2d", center: [0, 0], height: 4 } })`);
    assert.ok(await chrome.until(`!!document.querySelector(".scene canvas:not(#solid)")`), "the flat view");
    await sleep(300);
    await ev(`document.querySelector(".scene").focus(), window.keep("flat"), null`);
    await key("ArrowRight");
    assert.deepEqual(await heard(), ["ArrowRight"]);
    await key("+");
    await sleep(200);
    assert.ok((await ev<number>(`window.keep("nearer"), window.differs("flat", "nearer")`)) > 30, "zoomed");
    assert.deepEqual(await ev("window.errors"), []);
  } finally {
    await chrome.close();
  }
});
