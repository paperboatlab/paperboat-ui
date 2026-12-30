// A SceneView's picture in Chromium (sceneView.page.tsx): it has the screen's own pixels, on a dense screen and at any
// interface scale of a tab, and a large view is held to MAX_PIXELS. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_PIXELS } from "../../src/stage/scene/pixels.ts";
import { NO_CHROMIUM, openChromium } from "../browser.ts";

test("the picture has the screen's pixels, through the interface scale, up to a limit", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("scene-sharp", {
    width: 1200,
    height: 800,
    args: ["--allow-file-access-from-files", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });
  const { ev } = chrome;
  const screen = (deviceScaleFactor: number) =>
    chrome.send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor, mobile: false });
  /** The interface scale as a browser tab takes it, and the view's size in CSS pixels. */
  const set = (zoom: number, width = 800, height = 500) =>
    ev(`document.documentElement.style.zoom = "${zoom}",
      Object.assign(document.querySelector("#root > div").style, { width: "${width}px", height: "${height}px" }), null`);
  /** The bitmap is to be `width` x `height` pixels, on a canvas as wide as the view: waited for, as a slow machine
   *  draws it later. */
  const comes = async (width: number, height: number, why?: string) => {
    const is = `(c => [c.width, c.height, parseFloat(c.style.width) === c.closest(".scene").clientWidth])(document.querySelector(".scene canvas"))`;
    await chrome.until(`JSON.stringify(${is}) === "[${width},${height},true]"`, 200);
    assert.deepEqual(await ev(is), [width, height, true], why);
  };
  try {
    await screen(1);
    await chrome.navigate(await chrome.bundle("test/stage/sceneView.page.tsx"));
    assert.ok(await chrome.until(`!!document.querySelector(".scene canvas")`), "the scene");
    await comes(800, 500);
    // the view keeps its CSS size; only the zoom makes it larger on the screen
    await set(1.5);
    await comes(1200, 750, "at 150 %");
    await set(0.75);
    await comes(600, 375, "at 75 %");
    // a view laid out as a share of the window keeps its pixels on the screen as the scale changes: its CSS size alone does
    await set(1);
    await comes(800, 500);
    await set(1.25, 640, 400);
    await comes(800, 500, "the same pixels on the screen at 125 %");
    await screen(2);
    await set(1);
    await comes(1600, 1000, "on a 2x screen");

    // 1600 x 1200 CSS pixels are 7.7 million on that screen
    const most = Math.sqrt(MAX_PIXELS / (1600 * 1200));
    await set(1, 1600, 1200);
    await comes(Math.floor(1600 * most), Math.floor(1200 * most), "held to the limit, in its shape");
    // a view that is past the limit at one pixel for each CSS pixel is not drawn with fewer
    await set(1, 2400, 2000);
    await comes(2400, 2000);
    // changes one upon another, before the view is drawn: the last one stands
    await set(1, 800, 500);
    await set(1.5, 400, 300);
    await comes(1200, 900, "two changes, one upon the other");
    await ev(`new Promise((done) => { document.querySelector("#root > div").style.width = "700px";
      requestAnimationFrame(() => { document.documentElement.style.zoom = "1"; done(null); }); })`);
    await comes(1400, 600, "two changes a frame apart");
    assert.deepEqual(await ev("window.errors"), []);
  } finally {
    await chrome.close();
  }
});
