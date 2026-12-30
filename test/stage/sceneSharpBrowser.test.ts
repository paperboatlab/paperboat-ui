// A SceneView's picture in Chromium (sceneView.page.tsx): it has the screen's own pixels, on a dense screen and at any
// interface scale of a tab, and a large view is held to MAX_PIXELS. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_PIXELS } from "../../src/stage/scene/pixels.ts";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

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
  /** The interface scale as a browser tab takes it, and the view's size in CSS pixels; then the bitmap's size. */
  const drawn = async (zoom: number, width = 800, height = 500) => {
    await ev(`document.documentElement.style.zoom = "${zoom}",
      Object.assign(document.querySelector("#root > div").style, { width: "${width}px", height: "${height}px" }), null`);
    await sleep(300);
    return ev<[number, number]>(`(({ width, height }) => [width, height])(document.querySelector(".scene canvas"))`);
  };
  try {
    await screen(1);
    await chrome.navigate(await chrome.bundle("test/stage/sceneView.page.tsx"));
    assert.ok(await chrome.until(`!!document.querySelector(".scene canvas")`), "the scene");
    assert.deepEqual(await drawn(1), [800, 500]);
    // the view keeps its CSS size; only the zoom makes it larger on the screen
    assert.deepEqual(await drawn(1.5), [1200, 750], "at 150 %");
    assert.deepEqual(await drawn(0.75), [600, 375], "at 75 %");
    await screen(2);
    assert.deepEqual(await drawn(1), [1600, 1000], "on a 2x screen");

    // 1600 x 1200 CSS pixels are 7.7 million on that screen
    const [width, height] = await drawn(1, 1600, 1200);
    assert.ok(width * height <= MAX_PIXELS * 1.001 && width * height > MAX_PIXELS * 0.99, `${width} x ${height}`);
    assert.ok(Math.abs(width / height - 4 / 3) < 0.01, "and its shape");
    // a view that is past the limit at one pixel for each CSS pixel is not drawn with fewer
    assert.deepEqual(await drawn(1, 2400, 2000), [2400, 2000]);
    assert.deepEqual(await ev("window.errors"), []);
  } finally {
    await chrome.close();
  }
});
