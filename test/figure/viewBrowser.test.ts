// FigureView in Chromium (demo/figure.tsx): the test figures draw, a 3D axis says its camera's angles, orbits, fits
// again, hides its grid and turns to perspective, linked axes move together and a reset brings them home, and a figure
// that throws fails alone. FIGURE_SHOTS=<dir> saves the page, light and dark. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

// SwiftShader by name: a headless Chromium on a machine with no usable GPU no longer falls back to it by itself.
const SOFTWARE_GL = ["--allow-file-access-from-files", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];

const box = (name: string) => `document.querySelector('[data-figure="${name}"]')`;
const all = (name: string, inside: string) => `[...${box(name)}.querySelectorAll(${JSON.stringify(inside)})]`;

test("FigureView: draws, a 3D axis turns and fits, linked axes move together, a broken figure fails alone", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("figure-view", { width: 1120, height: 1220, args: SOFTWARE_GL });
  const { send, ev, until } = chrome;
  try {
    const page = await chrome.bundle("demo/figure.tsx");
    await chrome.navigate(`${page}?broken=1`);
    assert.ok(await until(`!!${box("surface")}?.querySelector(".fig-ax3-stage canvas")`), "the 3D stage");
    await sleep(500);

    for (const name of ["lines", "bars", "fields", "linked"])
      assert.ok(await ev(`${all(name, ".fig-axis-cell canvas")}.every((c) => c.width > 100)`), `${name} draws`);
    assert.equal(await ev(`${all("linked", ".fig-axis-cell")}.length`), 2);
    assert.ok(await ev(`${all("fields", ".fig-colorbar-cell")}.length > 0`), "a colour bar");
    assert.match(await ev<string>(`${box("broken")}.textContent`), /This figure couldn't be drawn/);

    // the 3D axis: its angles, an orbit, the fit, orthographic, the grid
    const angles = () => ev<string>(`${box("surface")}.querySelector(".fig-ax3-angles").textContent`);
    const frame = () => ev<string>(`${box("surface")}.querySelector(".fig-ax3-stage canvas").toDataURL()`);
    const home = await angles();
    assert.match(home, /^az -?\d+° · el -?\d+°$/);
    const mouse = (type: string, [x, y]: number[], extra: object = {}) =>
      send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, ...extra });
    const [x, y] = await chrome.middle(`${box("surface")}.querySelector(".fig-ax3-stage canvas")`);
    await mouse("mousePressed", [x, y]);
    for (const step of [20, 40, 60]) await mouse("mouseMoved", [x + step, y], { buttons: 1 });
    await mouse("mouseReleased", [x + 60, y]);
    await sleep(400);
    assert.notEqual(await angles(), home, "a drag orbits");
    await chrome.key("Home");
    await sleep(400);
    assert.equal(await angles(), home, "fitted again");
    // the fit draws the view anew: a press gives it the keys again
    await chrome.click(x, y);
    await sleep(400);
    const gridded = await frame();
    await chrome.key("g");
    await sleep(400);
    assert.notEqual(await frame(), gridded, "no grid");
    // this figure is drawn orthographic (its perspectiveness is 0)
    const persp = `${all("surface", "button")}.find((b) => b.textContent === "Persp")`;
    const flat = await frame();
    await chrome.click(...(await chrome.middle(persp)));
    await sleep(400);
    assert.notEqual(await frame(), flat, "in perspective");

    // linked axes: a wheel over one zooms the other's x too, and Reset views brings both home
    const hashes = () => ev<string[]>(`${all("linked", ".fig-axis-cell canvas")}.map((c) => c.toDataURL())`);
    const [left0, right0] = await hashes();
    const [lx, ly] = await chrome.middle(`${box("linked")}.querySelector(".fig-axis-cell .u-over")`);
    await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: lx, y: ly, deltaX: 0, deltaY: -200 });
    await sleep(400);
    await mouse("mouseMoved", [1, 1]);
    await sleep(200);
    const [left1, right1] = await hashes();
    assert.notEqual(left1, left0, "zoomed");
    assert.notEqual(right1, right0, "its link follows");
    await chrome.click(...(await chrome.middle(`document.querySelector(".demo header button")`)));
    await sleep(600);
    assert.deepEqual(await hashes(), [left0, right0], "both home");

    for (const theme of ["light", "dark"]) {
      await chrome.navigate(`${page}?theme=${theme}`);
      assert.ok(await until(`!!${box("surface")}?.querySelector(".fig-ax3-stage canvas")`), "the 3D stage");
      await sleep(800);
      chrome.save("FIGURE_SHOTS", theme, await chrome.shot());
    }
  } finally {
    await chrome.close();
  }
});
