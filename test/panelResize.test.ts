// A side Panel sized by dragging its inner edge (the owner's wish: long file names can then be read). The app keeps the
// width (Panel `onWidth`); drag, arrow keys, Home and End, a double click for the default; between its limits; none
// while hidden or without `onWidth`. usePanelWidth keeps it in the browser. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
const store = new Map<string, string>();
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  },
});
Object.assign(dom.window.HTMLElement.prototype, { setPointerCapture() {}, releasePointerCapture() {} });
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/panel-resize-test.mjs");
await build({
  stdin: {
    contents:
      'export { Panel, usePanelWidth } from "./src/index.ts"; export { clampWidth } from "./src/layout/Panel.tsx";',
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
const { Panel, usePanelWidth, clampWidth } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

function Host({
  side,
  hidden,
  overlay,
  resizable = true,
}: {
  side: "left" | "right";
  hidden?: boolean;
  overlay?: boolean;
  resizable?: boolean;
}) {
  const [w, setW] = usePanelWidth(`test-${side}`, 250);
  return h(
    "div",
    null,
    h(
      Panel,
      { name: "Files", side, hidden, overlay, width: w, onWidth: resizable ? setW : undefined, onHidden() {} },
      "body",
    ),
    h("i", { className: "hookw" }, String(w)),
  );
}
const mount = async (props: Parameters<typeof Host>[0]) => {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  await act(async () => root.render(h(Host, props)));
  const handle = () => host.querySelector<HTMLElement>(".panel-handle");
  const width = () => Number((host.querySelector(".panel") as HTMLElement).style.width.replace("px", ""));
  const fire = (el: Element, type: string, init: Record<string, unknown> = {}) =>
    act(async () => {
      el.dispatchEvent(new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init }));
    });
  const key = (k: string, shiftKey = false) =>
    act(async () => {
      handle()!.dispatchEvent(
        new dom.window.KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true, cancelable: true }),
      );
    });
  const hookWidth = () => Number(host.querySelector(".hookw")!.textContent);
  return { root, handle, width, hookWidth, fire, key };
};

test("a left panel grows as its edge is dragged right, within its limits, and the width is kept", async () => {
  store.clear();
  const { root, handle, width, fire } = await mount({ side: "left" });
  assert.equal(width(), 250);
  assert.equal(handle()!.getAttribute("role"), "separator");
  assert.equal(handle()!.getAttribute("aria-label"), "Files width");
  await fire(handle()!, "pointerdown", { clientX: 250 });
  await fire(handle()!, "pointermove", { clientX: 330 });
  assert.equal(width(), 330);
  await fire(handle()!, "pointermove", { clientX: 2000 });
  assert.equal(width(), 640, "no wider than its maximum");
  await fire(handle()!, "pointermove", { clientX: 0 });
  assert.equal(width(), 200, "no narrower than its minimum");
  await fire(handle()!, "pointermove", { clientX: 400 });
  await fire(handle()!, "pointerup", { clientX: 400 });
  assert.equal(width(), 400);
  assert.equal(store.get("paperboat.width:test-left"), "400", "kept for the next time");
  await act(async () => root.unmount());
});

test("a right panel grows as its edge is dragged left", async () => {
  store.clear();
  const { root, handle, width, fire } = await mount({ side: "right" });
  await fire(handle()!, "pointerdown", { clientX: 700 });
  await fire(handle()!, "pointermove", { clientX: 600 });
  assert.equal(width(), 350);
  await fire(handle()!, "pointerup", { clientX: 600 });
  await fire(handle()!, "pointermove", { clientX: 100 });
  assert.equal(width(), 350, "no drag after the press is released");
  await act(async () => root.unmount());
});

test("the keys move the edge, Shift further, Home and End to the limits; a double click puts the default back", async () => {
  store.clear();
  const { root, handle, width, fire, key } = await mount({ side: "left" });
  await key("ArrowRight");
  assert.equal(width(), 266);
  await key("ArrowLeft");
  await key("ArrowLeft");
  assert.equal(width(), 234);
  await key("ArrowRight", true);
  assert.equal(width(), 298);
  await key("End");
  assert.equal(width(), 640);
  await key("Home");
  assert.equal(width(), 200);
  await fire(handle()!, "dblclick");
  assert.equal(width(), 250);
  await act(async () => root.unmount());
  // a right panel: the arrow that grows it points into the window
  const r = await mount({ side: "right" });
  await r.key("ArrowLeft");
  assert.equal(r.width(), 266);
  await act(async () => r.root.unmount());
});

test("no edge to drag while the panel is hidden, or when the app keeps no width", async () => {
  store.clear();
  const hiddenOne = await mount({ side: "left", hidden: true });
  assert.equal(hiddenOne.handle(), null);
  await act(async () => hiddenOne.root.unmount());
  const fixed = await mount({ side: "left", resizable: false });
  assert.equal(fixed.handle(), null);
  assert.equal(fixed.width(), 250);
  await act(async () => fixed.root.unmount());
});

test("usePanelWidth: a stored width opens the panel at it; nonsense is ignored", async () => {
  store.set("paperboat.width:test-left", "310");
  let m = await mount({ side: "left" });
  assert.equal(m.width(), 310);
  await act(async () => m.root.unmount());
  store.set("paperboat.width:test-left", '"wide"');
  m = await mount({ side: "left" });
  assert.equal(m.width(), 250);
  await act(async () => m.root.unmount());
});

test("a width kept from a wide window is held to the limits of a narrower one, and comes back when it widens", async () => {
  const range = { minWidth: 200, maxWidth: 640, mainMin: 320 };
  assert.equal(clampWidth(500, range, 1400), 500);
  assert.equal(clampWidth(500, range, 700), 380, "the window less the main view's minimum");
  assert.equal(clampWidth(500, range, 400), 200, "never under its minimum");
  assert.equal(clampWidth(900, range, 1400), 640);
  store.clear();
  store.set("paperboat.width:test-left", "500");
  const win = dom.window as unknown as { innerWidth: number };
  const before = win.innerWidth;
  win.innerWidth = 700;
  const m = await mount({ side: "left" });
  assert.equal(m.width(), 380, "opened in a narrow window");
  assert.equal(
    m.hookWidth(),
    500,
    "the hook gives the width the fit counts: the room for the main view is the fit's to keep",
  );
  assert.equal(store.get("paperboat.width:test-left"), "500", "the kept width is not lost");
  assert.equal(m.handle()!.getAttribute("aria-valuenow"), "380");
  await act(async () => {
    win.innerWidth = 1400;
    dom.window.dispatchEvent(new dom.window.Event("resize"));
  });
  assert.equal(m.width(), 500, "back in a wide window");
  await act(async () => m.root.unmount());
  win.innerWidth = before;
});

test("a panel folded for want of room and opened again lies over the main view at the width it has, not the docked one's", async () => {
  store.clear();
  store.set("paperboat.width:test-right", "312");
  const win = dom.window as unknown as { innerWidth: number };
  const before = win.innerWidth;
  win.innerWidth = 560; // the main view's 320 leaves 240 docked
  const docked = await mount({ side: "right" });
  assert.equal(docked.width(), 240, "docked, it leaves the main view its minimum");
  await act(async () => docked.root.unmount());
  const over = await mount({ side: "right", hidden: true, overlay: true });
  assert.equal(over.width(), 312, "over the main view, the width it has (the card's room is the Panel's own cap)");
  assert.equal(over.hookWidth(), 312);
  await act(async () => over.root.unmount());
  win.innerWidth = before;
});
