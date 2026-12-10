// The reader's margin presets (paperboat-ui#348; the approved mockup malachite-m6-m7): the three simple presets the
// note column takes (Zen, Normal, Fill), the margin a value stands for, the style a margin gives the reader's root,
// the frame in jsdom with each of them, and the setting (malachite.margin) that offers the same words.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { normalizeReaderMargin, READER_MARGINS, readerMarginStyle } from "../src/reader/readerModel.ts";
import { SETTINGS } from "../src/settings/settingsSchema.ts";
import { GUIDE } from "./fixtures/readerGuide.ts";

test("the margin presets: Zen, Normal and Fill, with their column and their gutter", () => {
  assert.deepEqual(
    READER_MARGINS.map((m) => m.value),
    ["zen", "normal", "fill"],
  );
  assert.deepEqual(
    READER_MARGINS.map((m) => m.label),
    ["Zen", "Normal", "Fill"],
  );
  assert.deepEqual(
    READER_MARGINS.map((m) => m.max),
    ["580px", "760px", "100%"],
  );
  // the desktop web docs' gutter is the smaller one, the same for every preset
  assert.deepEqual(
    READER_MARGINS.map((m) => m.padX),
    ["24px", "24px", "24px"],
  );
});

test("the margin a value stands for: the one it names, or the default", () => {
  assert.equal(normalizeReaderMargin("zen"), "zen");
  assert.equal(normalizeReaderMargin("normal"), "normal");
  assert.equal(normalizeReaderMargin("fill"), "fill");
  // anything else is the default, and says so
  assert.equal(normalizeReaderMargin("narrow"), "normal");
  assert.equal(normalizeReaderMargin(undefined), "normal");
  assert.equal(normalizeReaderMargin(null), "normal");
  assert.equal(normalizeReaderMargin(3), "normal");
});

test("the style a margin gives the reader's root: the column and the gutter", () => {
  assert.deepEqual(readerMarginStyle("zen"), { "--reader-doc-max": "580px", "--reader-doc-pad-x": "24px" });
  assert.deepEqual(readerMarginStyle("normal"), { "--reader-doc-max": "760px", "--reader-doc-pad-x": "24px" });
  assert.deepEqual(readerMarginStyle("fill"), { "--reader-doc-max": "100%", "--reader-doc-pad-x": "24px" });
});

test("the setting: malachite.margin, with the same three presets and words", () => {
  const s = SETTINGS.find((x) => x.key === "malachite.margin");
  assert.ok(s, "the setting is declared");
  assert.equal(s.page, "malachite");
  assert.equal(s.default, "normal");
  assert.deepEqual(s.values, ["zen", "normal", "fill"]);
  assert.deepEqual(s.labels, ["Zen", "Normal", "Fill"]);
});

// ── the frame, in jsdom ──
const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true, url: "http://localhost/" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Element: dom.window.Element,
  Node: dom.window.Node,
  MutationObserver: dom.window.MutationObserver,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  KeyboardEvent: dom.window.KeyboardEvent,
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
  CSS: { escape: (s: string) => s.replace(/[^\w-]/g, (c) => `\\${c}`) },
  matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  IS_REACT_ACT_ENVIRONMENT: true,
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener", "getComputedStyle"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/reader-margin-test.mjs");
await build({
  stdin: {
    contents: 'export * from "./src/reader/index.ts";',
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
const { Reader } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("the reader's own subpath exports the presets", async () => {
  const reader = await import(pathToFileURL(out).href);
  assert.deepEqual(reader.READER_MARGINS, READER_MARGINS);
  assert.equal(reader.normalizeReaderMargin("zen"), "zen");
  assert.deepEqual(reader.readerMarginStyle("fill"), { "--reader-doc-max": "100%", "--reader-doc-pad-x": "24px" });
});

/** The reader on the guide, with the margin it is given. */
async function open(margin?: string) {
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  await act(async () =>
    root.render(
      h(
        Reader,
        {
          contents: GUIDE,
          current: "stations/wiring",
          onGo: () => {},
          hub: "Simplicial user guide",
          width: 1280,
          windowKeys: false,
          ...(margin === undefined ? {} : { margin }),
        },
        h("h1", null, "page"),
      ),
    ),
  );
  const el = host.querySelector<HTMLElement>(".pb-reader")!;
  await act(async () => root.unmount());
  return el;
}

test("the frame: the margin gives the root the column and the gutter", async () => {
  const zen = await open("zen");
  assert.equal(zen.style.getPropertyValue("--reader-doc-max"), "580px");
  assert.equal(zen.style.getPropertyValue("--reader-doc-pad-x"), "24px");
  const normal = await open("normal");
  assert.equal(normal.style.getPropertyValue("--reader-doc-max"), "760px");
  assert.equal(normal.style.getPropertyValue("--reader-doc-pad-x"), "24px");
  const fill = await open("fill");
  assert.equal(fill.style.getPropertyValue("--reader-doc-max"), "100%");
  assert.equal(fill.style.getPropertyValue("--reader-doc-pad-x"), "24px");
});

test("the frame: no margin is Normal, and an unknown one is Normal too", async () => {
  const none = await open();
  assert.equal(none.style.getPropertyValue("--reader-doc-max"), "760px");
  const odd = await open("wide");
  assert.equal(odd.style.getPropertyValue("--reader-doc-max"), "760px");
});
