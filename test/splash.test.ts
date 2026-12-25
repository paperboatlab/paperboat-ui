// The splash hands over to an app that is ready (jsdom; the frames and the time are the test's own): in a window in front
// once its unfold is done, and in one that the browser draws seldom or never too.
import assert from "node:assert/strict";
import path from "node:path";
import { beforeEach, mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { FOLD_MS, FRAMES } from "../src/icons/fold.ts";

const dom = new JSDOM("<!doctype html><div id=r></div>");
let frames: FrameRequestCallback[] = [];
let hidden = false;
Object.defineProperty(dom.window.document, "hidden", { get: () => hidden });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  Image: dom.window.Image,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: (f: FrameRequestCallback) => frames.push(f),
  cancelAnimationFrame: () => {
    frames = [];
  },
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/splash-test.mjs");
await build({
  stdin: {
    contents: 'export { Splash } from "./src/icons/Splash.tsx"; export { markUrl } from "./src/icons/AppMark.tsx";',
    resolveDir: path.join(import.meta.dirname, ".."),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  platform: "node",
  packages: "external",
  outfile: out,
  jsx: "automatic",
  logLevel: "silent",
});
const { Splash, markUrl } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

const FOLD = FOLD_MS.simplicial;
const REST = markUrl("simplicial", FRAMES.simplicial + 1);
const shown = () => document.querySelector(".splash-mark")?.getAttribute("src");

beforeEach(() => {
  frames = [];
  hidden = false;
  mock.restoreAll();
  mock.timers.reset();
  mock.timers.enable({ apis: ["setTimeout"] });
});

/** A splash up for 400 ms, its unfold a third done. `drawn(ms)`: that much time in a window that is drawn, `passes(ms)`
 *  in one that isn't; `over`: how often it handed over. */
async function splash() {
  let over = 0;
  // the splash reads the test's clock too: it counts its 350 ms from its own birth, which on a busy computer is so long
  // after the test took the time that it saw itself as never shown, and handed over at once
  let now = performance.now();
  mock.method(performance, "now", () => now);
  const root = createRoot(document.getElementById("r")!);
  const show = (ready: boolean) =>
    act(async () => root.render(h(Splash, { app: "simplicial", say: "Connecting", ready, onReady: () => over++ })));
  const passes = (ms: number) => act(async () => mock.timers.tick(ms));
  const frame = () => act(async () => frames.splice(0).forEach((f) => void f(now)));
  const drawn = async (ms: number) => {
    for (const end = now + ms; now < end; ) {
      now += 20;
      await passes(20);
      await frame();
    }
  };
  await show(false);
  await frame();
  await drawn(400);
  return {
    ready: () => show(true),
    passes,
    frame,
    drawn,
    over: () => over,
    end: () => act(async () => root.unmount()),
  };
}

test("in front: the unfold is finished, then the app is ready, once", async () => {
  const s = await splash();
  await s.ready();
  await s.drawn(FOLD - 400 - 40);
  assert.equal(s.over(), 0, "the unfold isn't cut");
  await s.drawn(40);
  assert.equal(s.over(), 1);
  assert.equal(shown(), REST);
  await s.drawn(2 * FOLD);
  assert.equal(s.over(), 1);
  await s.end();
});

test("behind another window, drawn seldom: no longer than one unfold", async () => {
  const s = await splash();
  await s.ready();
  await s.passes(FOLD - 1);
  assert.equal(s.over(), 0);
  await s.passes(1);
  assert.equal(s.over(), 1);
  await s.frame();
  assert.equal(shown(), REST, "when it is drawn again");
  assert.equal(s.over(), 1);
  await s.end();
});

test("in a hidden tab: at once", async () => {
  const s = await splash();
  hidden = true;
  await s.ready();
  await s.passes(0);
  assert.equal(s.over(), 1);
  await s.end();
});
