// An app the kit has no mark for (P9, paperboat#261, mockup M1): AppMark and AppIcon show the app's own icon (`icon` in
// its app.toml, kept with the install) at the mark's size and corner, with no fold; with no icon, or one that doesn't
// load, the generic Apps icon. An app package's row on the Packages page shows its app's mark or icon. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { ICONS } from "../src/icons/iconSet.ts";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.assign(globalThis, {
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/app-icon-test.mjs");
await build({
  stdin: {
    contents:
      'export { AppMark } from "./src/icons/AppMark.tsx"; export { AppIcon, PackageRow } from "./src/packages/index.ts";',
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
  loader: { ".css": "empty", ".webp": "file" },
});
const { AppMark, AppIcon, PackageRow } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

async function mount(component: unknown, props: Record<string, unknown>) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () => root.render(h(component as never, props as never)));
  return { host, img: () => host.querySelector("img")!, done: () => act(async () => root.unmount()) };
}
const fail = (img: Element) =>
  act(async () => {
    img.dispatchEvent(new dom.window.Event("error"));
  });

test("a mark the kit has: its own, folding (a click plays it)", async () => {
  const m = await mount(AppMark, { app: "julix", size: 48, icon: "file:///icons/other.png" });
  assert.match(m.img().src, /marks\/julix\/rest\.webp$/, "the kit's mark wins over an icon");
  assert.equal(m.img().className, "app-mark");
  await m.done();
});

function checkStill(host: HTMLElement, name: "a-apps" | "mark-paperboat", size: number, label?: string) {
  assert.equal(host.querySelector("img"), null);
  const mark = host.querySelector<HTMLElement>(".app-mark.still")!;
  assert.equal(mark.style.width, `${size}px`);
  assert.equal(mark.style.height, `${size}px`);
  const svg = mark.querySelector("svg")!;
  const expected = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  expected.innerHTML = ICONS[name][1];
  assert.equal(svg.innerHTML, expected.innerHTML);
  assert.equal(svg.getAttribute("aria-label"), label ?? null);
  assert.equal(svg.getAttribute("aria-hidden"), label ? null : "true");
}

test("Paperboat uses the small mark through 24 px and the standalone artwork above it", async () => {
  const small = await mount(AppMark, { app: "paperboat", size: 24, label: "paperboat" });
  checkStill(small.host, "mark-paperboat", 24, "paperboat");
  await small.done();
  const large = await mount(AppMark, { app: "paperboat", size: 25, label: "paperboat" });
  assert.match(large.img().src, /marks\/paperboat\/mark\.svg$/);
  assert.equal(large.img().alt, "paperboat");
  await large.done();
});

test("a third-party icon that fails to load falls back to the Apps glyph at the same size", async () => {
  const m = await mount(AppMark, {
    app: "patio",
    size: 48,
    icon: "file:///home/u/apps/patio/icon.png",
    label: "patio",
  });
  assert.equal(m.img().src, "file:///home/u/apps/patio/icon.png");
  assert.equal(m.img().className, "app-mark own");
  assert.equal(m.img().width, 48);
  assert.equal(m.img().alt, "patio");
  await fail(m.img());
  checkStill(m.host, "a-apps", 48, "patio");
  await m.done();
});

const loaded = (img: Element) =>
  act(async () => {
    img.dispatchEvent(new dom.window.Event("load"));
  });
const frames = () => act(async () => void (await new Promise((r) => setTimeout(r, 50))));

test("a frame of the fold that fails to load (the server is gone): the last frame that loaded stays, the fold stops (malachite#355)", async () => {
  // jsdom has no matchMedia (motion is allowed), and its frames' clock is not Node's performance.now(), which the fold reads
  const was = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
  Object.assign(globalThis, {
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (cb: (t: number) => void) =>
      setTimeout(() => cb(performance.now()), 16) as unknown as number,
    cancelAnimationFrame: (id: number) => clearTimeout(id),
  });
  const m = await mount(AppMark, { app: "malachite", size: 24 });
  const rest = m.img().src;
  assert.match(rest, /marks\/malachite\/rest\.webp$/);
  await loaded(m.img());
  // a click starts the fold: its first frames are other pictures
  await act(async () => m.img().dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
  for (let i = 0; i < 40 && m.img().src === rest; i++) await frames(); // the fold's first frames are still the rest pose
  assert.notEqual(m.img().src, rest, "the fold is under way");
  // the frame that is showing fails: it is the rest pose again, and nothing more is asked for
  await fail(m.img());
  assert.equal(m.img().src, rest, "the last good frame, not a broken image");
  for (let i = 0; i < 10; i++) await frames();
  assert.equal(m.img().src, rest, "and the fold has stopped");
  await m.done();
  Object.assign(globalThis, { requestAnimationFrame: was.raf, cancelAnimationFrame: was.caf });
});

test("an app with no icon uses the Apps glyph", async () => {
  const m = await mount(AppMark, { app: "tidepool", size: 24 });
  checkStill(m.host, "a-apps", 24);
  await m.done();
});

test("AppIcon prefers the kit mark, then the app's own icon, then the Apps glyph", async () => {
  let m = await mount(AppIcon, { app: "simplicial", size: 22 });
  assert.match(m.img().src, /marks\/simplicial\/rest\.webp$/);
  await m.done();
  m = await mount(AppIcon, { app: "patio", icon: "file:///x/icon.png", size: 22 });
  assert.equal(m.img().src, "file:///x/icon.png");
  assert.equal(m.host.querySelector(".app-mark.still"), null);
  await m.done();
  m = await mount(AppIcon, { app: "tidepool", size: 22 });
  checkStill(m.host, "a-apps", 22);
  await m.done();
});

test("an app package's row: its app's mark, or the app's own icon (the package's `icon`), not the package glyph", async () => {
  const app = (name: string, more: object = {}) => ({
    name,
    version: "0.1.0",
    addons: [{ kind: "app", name, state: "installed" }],
    ...more,
  });
  let m = await mount(PackageRow, {
    pkg: app("julix", {
      version: "0.4.0",
      examples: 3,
      addons: [
        { kind: "app", name: "julix" },
        { kind: "example", name: "e" },
      ],
    }),
  });
  assert.match(m.img().src, /marks\/julix\/rest\.webp$/);
  assert.match(m.host.textContent!, /0\.4\.0 · the app · 3 examples/);
  await m.done();
  m = await mount(PackageRow, { pkg: app("patio", { icon: "file:///home/u/apps/patio/icon.png" }) });
  assert.equal(m.img().src, "file:///home/u/apps/patio/icon.png");
  await m.done();
});
