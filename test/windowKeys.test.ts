// The window keys follow the room they keep in the bar (Morph QA N4): a morph's landing slides the bar in from 18px
// above (morph.ts SHIFT, a Web Animation, which fires no DOM event), and keys placed while it slid stayed 18px too high
// for good. Placed during an animation of the bar, they are placed again when it ends. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div class=frame><div class=bar id=bar></div></div>", {
  pretendToBeVisual: true,
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  innerWidth: 1280,
  IS_REACT_ACT_ENVIRONMENT: true,
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
  MutationObserver: dom.window.MutationObserver,
});
for (const k of ["addEventListener", "removeEventListener", "dispatchEvent"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
Object.assign(dom.window, {
  paperboatWindow: { platform: "linux", minimize() {}, toggleMaximize() {}, close() {}, onMaximized: () => () => {} },
});

const out = path.join(import.meta.dirname, "../node_modules/.cache/window-keys-test.mjs");
await build({
  stdin: {
    contents: 'export { WindowKeys } from "./src/layout/WindowKeys.tsx";',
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
const { WindowKeys } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("keys placed while the bar slides in (a morph's landing) are placed again where it ends", async () => {
  const bar = document.getElementById("bar")!;
  let top = 27; // where the room is: 27 at rest, 9 while the bar is 18px up
  dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
    return {
      top,
      left: 1180,
      width: 96,
      height: 24,
      right: 1276,
      bottom: top + 24,
      x: 1180,
      y: top,
      toJSON() {},
    } as DOMRect;
  };
  let animations: { finished: Promise<unknown>; playState: string }[] = [];
  (bar as unknown as { getAnimations: () => unknown[] }).getAnimations = () => animations;
  const root = createRoot(bar);
  await act(async () => root.render(h(WindowKeys)));
  const keys = () => document.querySelector<HTMLElement>(".window-keys")!;
  assert.equal(keys().style.top, "27px");
  // the morph lands: the bar slides in from 18px above, and the page draws again meanwhile
  let end!: () => void;
  animations = [{ finished: new Promise<void>((r) => (end = r)), playState: "running" }];
  top = 9;
  await act(async () => void dispatchEvent(new dom.window.Event("resize")));
  assert.equal(keys().style.top, "9px");
  // it ends at rest: the keys follow, with no resize or render of their own
  top = 27;
  animations[0].playState = "finished"; // it fills: still listed, finished (no loop)
  await act(async () => {
    end();
    await new Promise((r) => setTimeout(r, 0));
  });
  assert.equal(keys().style.top, "27px", "the keys sit on the bar again");
  await act(async () => root.unmount());
});
