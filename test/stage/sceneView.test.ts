// SceneView in Chromium (sceneView.page.tsx): a click picks the entity under it, a plot layer's point, or nothing; the
// selection's outline, the floor grid, a picked point and the projection change the frame; a drag orbits and tells
// the camera; a rebuild (a new background, the axes triad) keeps the camera where the user left it and every entity,
// plot layer and label; a 2D view picks too. SCENE_PIXELS=<file> writes a hash of the frame at each step, to compare
// two builds. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { test } from "node:test";
import { NO_CHROMIUM, openChromium, sleep } from "../browser.ts";

test("SceneView: picks, outline, grid, picked point, projection, orbit, a rebuild that keeps the scene, and 2D", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("scene-view", {
    width: 900,
    height: 600,
    args: ["--allow-file-access-from-files"],
  });
  const { send, ev } = chrome;
  const pixels: Record<string, string> = {};
  try {
    await chrome.navigate(await chrome.bundle("test/stage/sceneView.page.tsx"));
    assert.ok(await chrome.until(`!!document.querySelector(".scene canvas")`), "the scene");
    const frames = () => sleep(300); // the frame loop draws on the next animation frames
    await frames();
    const noErrors = async () => assert.deepEqual(await ev("window.errors"), []);
    const snap = async (name: string) => {
      await frames();
      pixels[name] = await ev<string>("window.pixels()");
      await ev(`window.keep(${JSON.stringify(name)})`);
    };
    // WebGL frames are not byte-for-byte the same after a change and back; a few pixels may differ.
    // The smallest real change here, the picked point's dot, is some 80 pixels.
    const same = async (a: string, b: string) => {
      const n = await ev<number>(`window.differs(${JSON.stringify(a)}, ${JSON.stringify(b)})`);
      assert.ok(n < 30, `${a} and ${b} differ in ${n} pixels`);
    };
    const differ = async (a: string, b: string) => {
      const n = await ev<number>(`window.differs(${JSON.stringify(a)}, ${JSON.stringify(b)})`);
      assert.ok(n >= 30, `${a} and ${b} differ in only ${n} pixels`);
    };
    const set = async (patch: string) => {
      await ev(`window.set(${patch})`);
      await frames();
    };
    const box = await ev<{ x: number; y: number; w: number; h: number }>(
      `(() => { const r = document.querySelector(".scene canvas").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`,
    );
    const at = (px: number, py: number) => ({ x: box.x + px, y: box.y + py });
    const mouse = (type: string, p: { x: number; y: number }, extra: object = {}) =>
      send("Input.dispatchMouseEvent", { type, x: p.x, y: p.y, ...extra });
    const click = async (p: { x: number; y: number }) => {
      await mouse("mouseMoved", p);
      await mouse("mousePressed", p, { button: "left", clickCount: 1 });
      await mouse("mouseReleased", p, { button: "left", clickCount: 1 });
      await sleep(50);
    };
    const last = <T>(list: string) => ev<T>(`window.${list}.at(-1)`);

    await noErrors();
    await snap("start");

    // a click on the box picks it, with no plot layer under it
    await click(at(398, 225));
    assert.equal(await last("picks"), "box");
    // on the surface: no entity, the surface's point
    await click(at(450, 380));
    assert.equal(await last("picks"), null);
    const pick = await last<{ layerId: string; point: number[] }>("plotPicks");
    assert.equal(pick.layerId, "floor");
    assert.ok(Math.abs(pick.point[1]) < 0.05, "on the surface's plane");
    // on nothing at all
    await click(at(100, 60));
    assert.equal(await last("picks"), null);
    assert.equal(await last("plotPicks"), null);
    assert.equal(await ev("window.cameras.length"), 0, "a click is not an orbit");
    await snap("after clicks");
    await same("after clicks", "start");

    // the selection's outline, the floor grid and a picked point each change the frame, and back
    await set(`{ selected: ["box"] }`);
    await snap("outlined");
    await differ("outlined", "start");
    await set(`{ selected: [] }`);
    await snap("not outlined");
    await same("not outlined", "start");
    await set(`{ grid: false }`);
    await snap("no grid");
    await differ("no grid", "start");
    await set(`{ grid: true }`);
    await set(`{ pickedPoint: [0, 1.5, 0] }`);
    await snap("picked point");
    await differ("picked point", "start");
    await set(`{ pickedPoint: null }`);
    await snap("no picked point");
    await same("no picked point", "start");

    // iso, and back to perspective
    await set(`{ projection: "iso" }`);
    await snap("iso");
    await differ("iso", "start");
    await set(`{ projection: "persp" }`);
    await snap("persp again");

    // a drag orbits, and tells the camera
    await mouse("mouseMoved", at(600, 100));
    await mouse("mousePressed", at(600, 100), { button: "left", clickCount: 1 });
    for (const dx of [20, 40, 60, 80]) await mouse("mouseMoved", at(600 + dx, 100), { buttons: 1 });
    await mouse("mouseReleased", at(680, 100), { button: "left", clickCount: 1 });
    await frames();
    assert.ok((await ev<number>("window.cameras.length")) > 0, "the orbit told the camera");
    const orbited = await last<{ eye: number[] }>("cameras");
    await snap("orbited");
    await differ("orbited", "persp again");

    // a new background rebuilds the view: the camera stays where the orbit left it, and so does everything in it
    await set(`{ background: "#ffffff" }`);
    await snap("white");
    await differ("white", "orbited");
    await set(`{ background: undefined }`);
    await snap("rebuilt");
    await same("rebuilt", "orbited");
    // and so does the axes triad, which the plots and labels did not follow
    await set(`{ axes: true }`);
    await snap("triad");
    await differ("triad", "orbited");
    await set(`{ axes: false }`);
    await snap("rebuilt again");
    await same("rebuilt again", "orbited");
    const now = await last<{ eye: number[] }>("cameras");
    for (const [i, v] of now.eye.entries()) assert.ok(Math.abs(v - orbited.eye[i]!) < 1e-9, `eye ${now.eye}`);

    // a 2D view looks straight down z, 4 high: 125 px a unit, so the box (centred at y 0.5) is 62 px above the middle
    await set(`{ view: { mode: "2d", center: [0, 0], height: 4 } }`);
    assert.ok(await chrome.until(`!!document.querySelector(".scene canvas")`), "the 2D scene");
    await snap("2d");
    await differ("2d", "start");
    await click(at(400, 188));
    assert.equal(await last("picks"), "box");
    await click(at(700, 60));
    assert.equal(await last("picks"), null);
    await noErrors();
  } finally {
    await chrome.close();
    if (process.env.SCENE_PIXELS) writeFileSync(process.env.SCENE_PIXELS, `${JSON.stringify(pixels, null, 2)}\n`);
  }
});

// No WebGL (no GPU, a VM, remote desktop): canvases get no WebGL context, as when Chromium can't start one.
const NO_WEBGL = `{ const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest); }; }`;
// SwiftShader by name: a headless Chromium on a machine with no usable GPU no longer falls back to it by itself.
const SOFTWARE_GL = ["--allow-file-access-from-files", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const NOTICE = `document.querySelector(".scene [role=status]")?.textContent`;
const GROUND = `getComputedStyle(document.querySelector(".scene [role=status]")).backgroundColor`;
const SAYS = "3D view unavailableTurn on hardware acceleration or update the graphics driver.";

test("SceneView without WebGL: the notice in place of the picture, and the page goes on", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("scene-view-no-webgl", { width: 900, height: 600, args: SOFTWARE_GL });
  const { send, ev } = chrome;
  try {
    await send("Page.enable"); // without it Chromium takes the script and never runs it
    await send("Page.addScriptToEvaluateOnNewDocument", { source: NO_WEBGL });
    await chrome.navigate(await chrome.bundle("test/stage/sceneView.page.tsx"));
    assert.ok(await chrome.until(`!!${NOTICE}`), "the notice");
    assert.equal(await ev(NOTICE), SAYS);
    assert.equal(await ev(`!!document.querySelector(".scene canvas, .view-cube-home")`), false);
    const themes = await ev<string>(GROUND);
    // the props that fill a scene change with no scene to fill, and a rebuild fails the same way
    await ev(`window.set({ selected: ["box"], projection: "iso", pickedPoint: [0, 1, 0], background: "#ffffff" })`);
    await sleep(300);
    assert.equal(await ev(NOTICE), SAYS);
    // the notice stands on the scene's own background, as the picture would: its words take that paper's ink
    assert.equal(await ev(GROUND), "rgb(255, 255, 255)");
    await ev(`window.set({ background: undefined })`);
    assert.ok(await chrome.until(`${GROUND} === ${JSON.stringify(themes)}`), "the theme's again");
    assert.notEqual(themes, "rgb(255, 255, 255)");
    assert.deepEqual(await ev("window.errors"), []);
  } finally {
    await chrome.close();
  }
});

test("SceneView, its WebGL context lost: the notice over the canvas until it comes back", {
  skip: NO_CHROMIUM,
  timeout: 120_000,
}, async () => {
  const chrome = await openChromium("scene-view-lost", { width: 900, height: 600, args: SOFTWARE_GL });
  const { ev } = chrome;
  try {
    await chrome.navigate(await chrome.bundle("test/stage/sceneView.page.tsx"));
    assert.ok(await chrome.until(`!!document.querySelector(".scene canvas")`), "the scene");
    await sleep(300);
    assert.equal(await ev(`${NOTICE} ?? null`), null);
    await ev(`window.keep("before")`);
    await ev(`window.gl = document.querySelector(".scene canvas").getContext("webgl2").getExtension("WEBGL_lose_context"),
      window.gl.loseContext()`);
    assert.ok(await chrome.until(`!!${NOTICE}`), "the notice");
    assert.equal(await ev(NOTICE), SAYS);
    // it covers the canvas and the view cube's Home key
    assert.equal(
      await ev(`[".scene canvas", ".view-cube-home"].every((s) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).closest("[role=status]");
      })`),
      true,
    );
    await ev("window.gl.restoreContext()");
    assert.ok(await chrome.until(`!${NOTICE}`), "the notice goes");
    await sleep(300);
    await ev(`window.keep("after")`);
    const changed = await ev<number>(`window.differs("before", "after")`);
    assert.ok(changed < 30, `the picture is back: ${changed} pixels differ`);
    assert.deepEqual(await ev("window.errors"), []);
  } finally {
    await chrome.close();
  }
});
