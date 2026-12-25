// SceneView's meshes from files in Chromium (meshScene.page.tsx): each kind drawn where its entity stands and in its
// own colours or the entity's, one copy on the graphics card for all entities and frames and none after the last, what
// the app is told, the box of wires for a file that can't be read, picking, a rebuild and another theme, and a 2D view.
// MESH_TIMES=1 prints how long 360,000 triangles took. Skipped where no Chromium is installed.
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import * as esbuild from "esbuild";
import { meshWorker } from "../../src/stage/build.js";
import type { SceneMesh } from "../../src/stage/index.ts";
import { type Chromium, NO_CHROMIUM, openChromium, sleep } from "../browser.ts";
import { ARM } from "../fixtures/meshSamples.ts";

let chrome: Chromium;
const options = { skip: NO_CHROMIUM, timeout: 60_000 };
/** What was last asked for is drawn: a new view's first frame can take a while on a busy computer. */
const frames = async () => {
  await chrome.ev("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))))");
  assert.ok(await chrome.until("window.colour(1, 1) !== null"), "a frame");
};
const told = () => chrome.ev<SceneMesh[] | undefined>("window.told.at(-1)");
/** Every file the app was told of has come to an end. */
const settled = async () => {
  assert.ok(
    await chrome.until(`window.told.at(-1)?.every((m) => m.state !== "reading")`),
    JSON.stringify(await told()),
  );
  await frames();
};
const show = async (entities: object[], props: object = {}) => {
  await chrome.ev(`window.show(${JSON.stringify(entities)}, ${JSON.stringify(props)}), null`);
  await frames();
};
const colour = (x: number, y: number) => chrome.ev<[number, number, number]>(`window.colour(${x}, ${y})`);
const gpu = () => chrome.ev<{ bytes: number; made: number; freed: number }>("({ ...window.gpu })");
/** An arm 2.4 long, lying along x with its middle at (x, y): 161 px by 32 px, light from the front. */
const arm = (id: string, src: string, x: number, y: number, more: object = {}) => ({
  id,
  src,
  pos: [x - 0.96, y, 0],
  scale: /\.gl/.test(src) ? [20, 20, 20] : [0.02, 0.02, 0.02],
  ...more,
});
const px = (x: number, y: number) => [400 + x * 67, 250 - y * 67] as const;
const white = [255, 255, 255];
const isRed = ([r, g, b]: number[]) => r! > 100 && g! < r! / 2 && b! < r! / 2;
const isBlue = ([r, g, b]: number[]) => b! > 100 && r! < b! / 2 && g! < b!;

if (!NO_CHROMIUM) {
  before(async () => {
    chrome = await openChromium("mesh-scene", {
      width: 900,
      height: 600,
      args: ["--allow-file-access-from-files", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });
    await meshWorker({ esbuild, outfile: join(chrome.dir, "mesh-worker.js") });
    await chrome.navigate(await chrome.bundle("test/stage/meshScene.page.tsx"));
    assert.ok(await chrome.until(`!!document.querySelector(".scene canvas")`), "the scene");
  });
  beforeEach(async () => {
    await show([]);
    await chrome.ev("window.another(), null"); // nothing kept from the test before
    await frames();
    await chrome.ev("Object.assign(window, { brought: [], told: [], picks: [], errors: [] }), null");
  });
  after(() => chrome?.close());
}
const noErrors = async () => assert.deepEqual(await chrome.ev("window.errors"), []);

test("each kind stands where its entity does, in its own colours or the entity's", options, async () => {
  const names = ["arm.stl", "arm-text.stl", "arm.ply", "arm-text.ply", "arm.obj", "arm.glb", "arm.gltf"];
  await show(names.map((src, i) => arm(src, src, 0, 2.4 - i * 0.8)));
  await settled();
  for (const [i] of names.entries()) {
    const [x, y] = px(0, 2.4 - i * 0.8);
    assert.notDeepEqual(await colour(x, y), white, names[i]);
    assert.deepEqual(await colour(x, y + 27), white, `between ${names[i]} and the next`);
  }
  // a colour from outside covers the file's own: its picture, its materials and its corners' colours
  await show(names.map((src, i) => arm(src, src, 0, 2.4 - i * 0.8, { color: "#d00000" })));
  for (const [i] of names.entries()) assert.ok(isRed(await colour(...px(0, 2.4 - i * 0.8))), names[i]);
  assert.equal(await chrome.ev(`window.brought.filter((n) => n === "arm.stl").length`), 1);
  await noErrors();
});

test(
  "the app is told how each file stands: its size, what it misses, and the sentence when it fails",
  options,
  async () => {
    await show([
      arm("left", "arm.stl", -2, 0),
      arm("right", "arm.stl", 2, 0),
      arm("lost", "gone/base.stl", 0, 2),
      arm("step", "arm.step", 0, -2),
    ]);
    const first = await chrome.ev<SceneMesh[]>("window.told[0]");
    assert.deepEqual(first[0], { src: "arm.stl", entities: ["left", "right"], state: "reading" });
    await settled();
    const [stl, lost, step] = (await told())!;
    assert.equal(stl!.state, "drawn");
    assert.deepEqual([stl!.unit, stl!.missing], [null, []]);
    stl!.bounds!.max.forEach((v, i) => assert.ok(Math.abs(v - ARM.bounds.max[i]!) < 1e-4));
    assert.deepEqual(lost, {
      src: "gone/base.stl",
      entities: ["lost"],
      state: "failed",
      message: "base.stl isn't there.",
      trouble: "absent",
    });
    assert.equal(step!.trouble, "kind");
    // a move is no news; another entity is
    const heard = await chrome.ev<number>("window.told.length");
    await chrome.ev(`window.turn("left", 5)`);
    assert.equal(await chrome.ev("window.told.length"), heard);
    await show([arm("right", "arm.stl", 2, 0)]);
    assert.deepEqual(
      (await told())!.map((m) => m.entities),
      [["right"]],
    );
    // an app that gives no files is told so too
    await chrome.ev(`window.show([{ id: "a", src: "arm.stl", pos: [0, 0, 0] }], { meshes: undefined }), null`);
    await settled();
    assert.equal((await told())![0]!.trouble, "window");
    await noErrors();
  },
);

test(
  "a file that can't be read leaves a box of wires of one size on the screen, which a click picks",
  options,
  async () => {
    const lost = { id: "lost", src: "gone.stl", pos: [-2, 0, 0] };
    await show([
      { ...lost, scale: [0.001, 0.001, 0.001] },
      { ...lost, id: "sized", pos: [2, 0, 0], size: [2, 1, 0.5] },
    ]);
    await settled();
    const pick = async (x: number, y: number) => {
      await chrome.click(...px(x, y));
      await sleep(50);
      return chrome.ev("window.picks.at(-1)");
    };
    assert.equal(await pick(-2, 0), "lost");
    assert.equal(await pick(-2.2, 0.2), "lost");
    assert.equal(await pick(-2.6, 0), null);
    assert.equal(await pick(2.9, 0.4), "sized");
    assert.equal(await pick(2.9, 0.7), null);
    // and a mesh that is there, where its triangles are and not in the box round them
    await show([arm("bar", "arm.stl", 0, 0, { rot: [0, 0, Math.PI / 4] })]);
    await settled();
    const [cx, cy] = [-0.96 + 0.96 * Math.SQRT1_2, 0.96 * Math.SQRT1_2];
    assert.equal(await pick(cx, cy), "bar");
    assert.equal(await pick(cx + 0.5, cy - 0.5), null);
    await noErrors();
  },
);

test("one copy for forty entities and every frame, freed with the last", options, async () => {
  const forty = Array.from({ length: 40 }, (_, i) =>
    arm(`a${i}`, "arm.stl", -3 + (i % 5) * 1.5, 3 - Math.floor(i / 5) * 0.8, { color: i % 2 ? "#d00000" : "#0040d0" }),
  );
  const before = await gpu();
  await show(forty);
  await settled();
  const drawn = await gpu();
  // positions, directions and corners of the triangles, once
  assert.equal(drawn.made - before.made, 3);
  assert.equal(drawn.bytes - before.bytes, ARM.triangles * 3 * (12 + 12 + 4));
  assert.ok(isBlue(await colour(...px(-3, 3))) && isRed(await colour(...px(-1.5, 3))));
  await chrome.ev(`window.turn("a0", 30)`);
  await show(forty.slice(39));
  assert.deepEqual(await gpu(), drawn, "nothing sent or freed for a frame, nor while one is left");
  await show([]);
  assert.equal((await gpu()).freed - drawn.freed, 3);
  assert.deepEqual(await told(), []);

  // drawn again at once it isn't read again; later it is
  await show(forty.slice(39));
  await settled();
  assert.deepEqual(await chrome.ev("window.brought"), ["arm.stl"]);
  await show([]);
  await sleep(1200);
  await show(forty.slice(39));
  await settled();
  assert.deepEqual(await chrome.ev("window.brought"), ["arm.stl", "arm.stl"]);
  await noErrors();
});

test("another theme, a rebuild and the next run draw the files they have; new files are read", options, async () => {
  const both = [arm("own", "arm.obj", 0, 1), arm("none", "arm.stl", 0, -1), arm("lost", "gone.stl", 2, -2)];
  await show(both);
  await settled();
  const [light, own] = [await colour(...px(0, -1)), await colour(...px(0, 1))];
  const [brought, heard] = await chrome.ev<number[]>("[window.brought.length, window.told.length]");
  await chrome.ev(`document.documentElement.dataset.theme = "dark", null`);
  await chrome.until(`(window.colour(${px(0, -1)}) ?? [${light}]).join() !== "${light}"`);
  assert.notDeepEqual(await colour(...px(0, -1)), light, "a file with no colour takes the theme's");
  await show(both, { background: "#ff00ff" });
  assert.deepEqual(await colour(...px(0, 1)), own, "a file's own colour stays");
  await show(both, { runs: 2 });
  await settled();
  assert.deepEqual(await chrome.ev("window.brought.length"), brought, "nothing is asked for again");
  const news = await chrome.ev<SceneMesh[][]>(`window.told.slice(${heard})`);
  assert.ok(news.length <= 1 && news.flat().every((m) => m.state !== "reading"), "nor is the app told it is");
  await chrome.ev(`delete document.documentElement.dataset.theme, window.another(), null`);
  await chrome.until(`window.brought.length === ${brought! * 2}`);
  await settled();
  assert.equal(await chrome.ev("window.brought.length"), brought! * 2, "another store's files are other files");
  assert.notDeepEqual(await colour(...px(0, 1)), white);
  await noErrors();
});

test("no frame is empty: the view built again for another ground or theme, and another size", options, async () => {
  await show([arm("a", "arm.stl", 0, 0)]);
  await settled();
  for (const change of [
    `window.show([], { background: "#ff00ff" })`,
    `document.documentElement.dataset.theme = "dark"`,
    `delete document.documentElement.dataset.theme`,
    `document.querySelector(".scene").parentElement.style.width = "700px"`,
    `document.querySelector(".scene").parentElement.style.width = "800px"`,
  ]) {
    // what each frame showed, looked at once it is painted: a canvas put there since then shows in the next one
    const empty = await chrome.ev<number>(`(async () => {
      ${change};
      const canvas = () => document.querySelector(".scene canvas");
      let empty = 0;
      for (let i = 0; i < 12; i++) {
        const shown = await new Promise((r) => requestAnimationFrame(() => {
          const { port1, port2 } = new MessageChannel(), shown = canvas();
          port1.onmessage = () => r(shown);
          port2.postMessage(0);
        }));
        if (canvas() === shown && !window.colour(1, 1)) empty++;
      }
      return empty;
    })()`);
    assert.equal(empty, 0, change);
  }
  await noErrors();
});

test("a view in a place with a theme of its own has that theme's colours", options, async () => {
  const [x, y] = px(0, 0);
  // no background, and no colour of its own nor the file's: both are the theme's
  await show([arm("a", "arm.stl", 0, 0)], { background: null });
  await settled();
  const around = `document.querySelector(".scene").parentElement.style`;
  await chrome.ev(
    `${around}.setProperty("--scene-bg", "#204060"), ${around}.setProperty("--text-muted", "#ff0000"), null`,
  );
  await chrome.ev(`document.documentElement.dataset.theme = "dark", null`);
  assert.ok(await chrome.until(`window.colour(2, 2)?.join() === "32,64,96"`), "the ground");
  assert.ok(
    await chrome.until(`window.colour(${x}, ${y})?.[0] > 150 && window.colour(${x}, ${y})[1] < 60`),
    "the mesh",
  );
  await chrome.ev(`${around}.removeProperty("--scene-bg"), ${around}.removeProperty("--text-muted"), null`);
  await chrome.ev("delete document.documentElement.dataset.theme, null");
  await noErrors();
});

test("see-through, wires, the selection's box, and a 2D view", options, async () => {
  const bar = (more: object = {}) => [arm("bar", "arm.stl", 0, 0, { color: "#0040d0", ...more })];
  await show(bar());
  await settled();
  const [x, y] = px(0, 0);
  const whole = await colour(x, y);
  await show(bar({ opacity: 0.3 }));
  assert.ok((await colour(x, y))[0] > whole[0]! + 60, "the white behind it shows");
  await show(bar({ wireframe: true, wireframeColor: "#ff0000" }));
  const across = await chrome.ev<number>(
    `Array.from({ length: 30 }, (_, i) => window.colour(${x} - 40 + i * 3, ${y} - 6)).filter(([r]) => r > ${whole[0]! + 40}).length`,
  );
  assert.ok(across > 0, "its edges");
  // the box's corner, outside the arm's round end
  const [cx, cy] = px(1.2, 0.24);
  const corner = () =>
    chrome.ev<number>(
      `Array.from({ length: 49 }, (_, i) => window.colour(${cx} - 3 + (i % 7), ${cy} - 3 + Math.floor(i / 7)).join()).filter((c) => c !== "255,255,255").length`,
    );
  await show(bar());
  assert.equal(await corner(), 0);
  await show(bar(), { selected: ["bar"] });
  assert.ok((await corner()) > 0, "the selection's box");
  // from above, 4 high: 125 px a unit
  await show(bar(), { view: { mode: "2d", center: [0, 0], height: 4 } });
  await settled();
  assert.ok(isBlue(await colour(400 - 140, 250)), "drawn without light");
  await chrome.click(400 - 140, 250);
  await sleep(50);
  assert.equal(await chrome.ev("window.picks.at(-1)"), "bar");
  await noErrors();
});

test("a file of 360,000 triangles: drawn, and moved in each frame", options, async () => {
  await chrome.ev("window.from = performance.now(), null");
  await show([{ id: "ball", src: "ball.stl", pos: [0, 0, 0], scale: [0.02, 0.02, 0.02] }]);
  await settled();
  const all = await chrome.ev<number>("performance.now() - window.from");
  const sent = await gpu();
  const frame = await chrome.ev<number>(`window.turn("ball", 4)`);
  assert.deepEqual(await gpu(), sent);
  if (process.env.MESH_TIMES)
    console.log(
      `on the screen after ${Math.round(all)} ms, then ${Math.round(frame)} ms a frame, without a graphics card`,
    );
  assert.notDeepEqual(await colour(400, 250), white);
  await noErrors();
});
