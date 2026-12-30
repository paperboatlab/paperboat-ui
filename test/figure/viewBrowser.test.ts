// FigureView in Chromium (demo/figure.tsx): the test figures draw, a 3D axis says its camera's angles, orbits, fits
// again, hides its grid and turns to perspective, linked axes move together and a reset brings them home, a figure that
// throws fails alone, and in a page that scrolls the wheel is the page's unless Ctrl is held. On a small card the
// drawing has the room and a 3D axis's foot lies over its stage. FIGURE_SHOTS=<dir> saves the page, light and dark, and
// the small cards. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CTRL, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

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
    // a 3D axis's title is a 2D one's in size and height, and as it has a line of its own it is in the middle
    const title = (name: string) =>
      ev<{ size: string; top: number; off: number }>(`(() => {
        const cell = ${box(name)}.querySelector(".fig-axis-cell, .fig-ax3-cell");
        const el = cell.querySelector(".fig-ax3-title, .pb-plot-name");
        const text = document.createRange();
        text.selectNodeContents(el);
        const at = text.getBoundingClientRect(), around = cell.getBoundingClientRect();
        return {
          size: getComputedStyle(el).fontSize,
          top: at.top - around.top,
          off: (at.left + at.right - around.left - around.right) / 2,
        };
      })()`);
    const inRow = await title("bars"),
      solid = await title("surface");
    assert.deepEqual([solid.size, solid.top], [inRow.size, inRow.top]);
    assert.ok(Math.abs(solid.off) <= 1, `the 3D title is ${solid.off} px off the middle`);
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
    // the view is drawn anew, and the next key still reaches it
    const inView = () => ev(`${box("surface")}.querySelector(".scene") === document.activeElement`);
    assert.ok(await inView(), "the view keeps the focus");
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

    // in a page that scrolls, the wheel is the page's over a 2D and a 3D axis; with Ctrl it zooms
    await chrome.navigate(`${page}?page=1`);
    await chrome.resize(1120, 500);
    assert.ok(await until(`!!${box("surface")}?.querySelector(".fig-ax3-stage canvas")`), "the 3D stage");
    await sleep(800);
    const top = () => ev<number>("document.scrollingElement.scrollTop");
    for (const [name, inside] of [
      ["lines", ".fig-axis-cell .u-over"],
      ["surface", ".fig-ax3-stage canvas"],
    ]) {
      await ev(`${box(name!)}.scrollIntoView({ block: "center" })`);
      const at = await chrome.middle(`${box(name!)}.querySelector("${inside}")`);
      const drawn = () =>
        ev<string>(
          `${box(name!)}.querySelector("${inside === ".fig-ax3-stage canvas" ? inside : ".fig-axis-cell canvas"}").toDataURL()`,
        );
      const wheel = (modifiers = 0) =>
        send("Input.dispatchMouseEvent", { type: "mouseWheel", x: at[0], y: at[1], deltaX: 0, deltaY: 60, modifiers });
      await mouse("mouseMoved", [1, 1]);
      const before = await drawn();
      const from = await top();
      await wheel();
      assert.ok(await until(`document.scrollingElement.scrollTop > ${from}`), `${name}: the page scrolls`);
      await mouse("mouseMoved", [1, 1]);
      await sleep(400);
      assert.equal(await drawn(), before, `${name}: and the figure stays`);
      await ev(`${box(name!)}.scrollIntoView({ block: "center" })`);
      await sleep(200);
      const held = await top();
      await wheel(CTRL);
      await mouse("mouseMoved", [1, 1]);
      await sleep(400);
      assert.notEqual(await drawn(), before, `${name}: Ctrl zooms`);
      assert.equal(await top(), held);
    }

    await chrome.resize(1120, 1220);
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

test("FigureView on a small card: the drawing keeps the room, a 3D foot lies over its stage", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("figure-tile", { width: 1120, height: 700, args: SOFTWARE_GL });
  const { send, ev, until } = chrome;
  try {
    await chrome.navigate(`${await chrome.bundle("demo/figure.tsx")}?tile=1`);
    assert.ok(await until(`!!${box("surface")}?.querySelector(".fig-ax3-stage canvas")`), "the 3D stage");
    await sleep(800);
    const heights = () =>
      ev<number[]>(`[${box("lines")}.querySelector(".u-over"), ${box("surface")}.querySelector(".fig-ax3-stage")]
        .map((e) => e.offsetHeight)`);
    const [drawing, stage] = await heights();
    assert.ok(drawing! >= 90, `the 2D drawing's ${drawing} px of 170`);
    assert.ok(stage! >= 130, `the 3D stage's ${stage} px of 170`);
    const foot = () =>
      ev<{ opacity: string; over: number }>(`(() => {
        const cell = ${box("surface")};
        const foot = cell.querySelector(".fig-ax3-foot");
        const stage = cell.querySelector(".fig-ax3-stage").getBoundingClientRect();
        return { opacity: getComputedStyle(foot).opacity, over: stage.bottom - foot.getBoundingClientRect().top };
      })()`);
    const away = await foot();
    assert.equal(away.opacity, "0", "out of the way");
    assert.ok(away.over > 0, "over the stage");
    chrome.save("FIGURE_SHOTS", "tile", await chrome.shot());
    const [x, y] = await chrome.middle(`${box("surface")}.querySelector(".fig-ax3-stage canvas")`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await sleep(500);
    assert.equal((await foot()).opacity, "1", "under the pointer");
    assert.deepEqual(await heights(), [drawing, stage], "and nothing moves");
  } finally {
    await chrome.close();
  }
});
