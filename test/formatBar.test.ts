// FormatBar: compact floating selection formatting toolbar anchored above a selection rect via useFloat/placeFloat,
// flipping below when clipped, preserving editor selection on click, and using --z-float.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });

const out = path.join(import.meta.dirname, "../node_modules/.cache/format-bar-test.mjs");
await build({
  stdin: {
    contents:
      'export { FormatBar } from "./src/dialogs/FormatBar.tsx"; export { FormatBar as RootFormatBar, placeFloat } from "./src/index.ts";',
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
const { FormatBar, RootFormatBar, placeFloat } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

assert.equal(RootFormatBar, FormatBar, "FormatBar is exported from @paperboatlab/ui root");

const VIEW = { width: 1000, height: 700 };

test("placeFloat supports center alignment while clamping inside the window", () => {
  const sel = { top: 200, bottom: 220, left: 400, right: 500 };
  assert.deepEqual(placeFloat(sel, { width: 160, height: 32 }, VIEW, { side: "above", align: "center", gap: 8 }), {
    side: "above",
    top: 160,
    left: 370,
  });
  const nearLeft = { top: 200, bottom: 220, left: 4, right: 20 };
  assert.equal(
    placeFloat(nearLeft, { width: 160, height: 32 }, VIEW, { side: "above", align: "center", gap: 8 }).left,
    8,
  );
});

async function renderBar(props: Record<string, unknown>, { zoom = 1, width = 180, height = 32 } = {}) {
  Object.defineProperty(dom.window, "innerWidth", { value: VIEW.width, configurable: true });
  Object.defineProperty(dom.window, "innerHeight", { value: VIEW.height, configurable: true });
  document.documentElement.style.zoom = zoom === 1 ? "" : String(zoom);
  dom.window.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    return {
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: width,
      bottom: height,
      width,
      height,
      toJSON: () => ({}),
    } as DOMRect;
  };
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  await act(async () => root.render(h(FormatBar, props)));
  return { root, host };
}

test("FormatBar floats above selection rect centered, renders items + separators, and flips below near top", async () => {
  const picked: string[] = [];
  const items = [
    { id: "bold", label: "B", title: "Bold", style: "bold", active: true, onSelect: () => picked.push("bold") },
    { id: "italic", label: "I", title: "Italic", style: "italic", onSelect: () => picked.push("italic") },
    {
      id: "strike",
      label: "S",
      title: "Strikethrough",
      style: "strike",
      disabled: true,
      onSelect: () => picked.push("strike"),
    },
    "-",
    { id: "code", label: "</>", title: "Inline code", style: "mono", onSelect: () => picked.push("code") },
    { type: "separator", id: "sep-extra" },
    { id: "link", label: "[[", title: "Wikilink", style: "mono", onSelect: () => picked.push("link") },
    { id: "math", label: "$", title: "Math", style: "mono", onSelect: () => picked.push("math") },
  ];

  const { root } = await renderBar(
    { anchor: { top: 200, bottom: 220, left: 400, right: 500 }, items },
    { zoom: 1.25, width: 180, height: 32 },
  );
  const bar = document.body.querySelector<HTMLElement>(".pb-format-bar")!;
  assert.ok(bar, "rendered in document.body");
  assert.equal(bar.getAttribute("role"), "toolbar");
  assert.equal(bar.getAttribute("aria-label"), "Formatting");
  assert.equal(bar.style.top, `${(200 - 8 - 32) / 1.25}px`);
  assert.equal(bar.style.left, `${(450 - 90) / 1.25}px`);

  const buttons = [...bar.querySelectorAll<HTMLButtonElement>(".pb-format-btn")];
  assert.deepEqual(
    buttons.map((b) => b.textContent),
    ["B", "I", "S", "</>", "[[", "$"],
  );
  assert.equal(buttons[0].getAttribute("aria-pressed"), "true");
  assert.equal(buttons[1].getAttribute("aria-pressed"), "false");
  assert.equal(buttons[2].disabled, true);
  assert.equal(bar.querySelectorAll(".pb-format-sep").length, 2);

  // Clicking prevents default on mousedown so editor selection stays intact, and invokes onSelect on enabled items
  const md = new dom.window.MouseEvent("mousedown", { bubbles: true, cancelable: true });
  buttons[1].dispatchEvent(md);
  assert.equal(md.defaultPrevented, true, "mousedown prevented to preserve editor selection");
  await act(async () => {
    buttons[1].click();
    buttons[2].click();
  });
  assert.deepEqual(picked, ["italic"], "enabled item runs, disabled item does not");

  // Near top edge: flips below selection
  await act(async () => root.render(h(FormatBar, { anchor: { top: 10, bottom: 30, left: 400, right: 500 }, items })));
  const flipped = document.body.querySelector<HTMLElement>(".pb-format-bar")!;
  assert.equal(flipped.style.top, `${(30 + 8) / 1.25}px`, "flips below when clipped at top");
  await act(async () => root.unmount());
});

test("FormatBar calls onClose on Escape and hides when anchor=null or visible=false", async () => {
  let closed = 0;
  const items = [{ id: "b", label: "B", onSelect: () => {} }];
  const { root } = await renderBar({
    anchor: { top: 200, bottom: 220, left: 300, right: 360 },
    items,
    onClose: () => {
      closed++;
    },
  });
  await act(async () => {
    document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.equal(closed, 1);

  await act(async () => root.render(h(FormatBar, { anchor: null, items })));
  assert.equal(document.body.querySelector(".pb-format-bar"), null);
  await act(async () =>
    root.render(h(FormatBar, { anchor: { top: 200, bottom: 220, left: 300, right: 360 }, items, visible: false })),
  );
  assert.equal(document.body.querySelector(".pb-format-bar"), null);
  await act(async () => root.unmount());
});

test("FormatBar CSS uses semantic tokens and --z-float", () => {
  const css = readFileSync(path.join(import.meta.dirname, "../src/ui.css"), "utf8");
  const bar = css.match(/\.pb-format-bar\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(bar, /position:\s*fixed/);
  assert.match(bar, /z-index:\s*var\(--z-float\)/);
  assert.match(bar, /background:\s*var\(--surface-raised\)/);
  assert.match(bar, /border:\s*1px solid var\(--line\)/);
  assert.match(bar, /box-shadow:\s*var\(--shadow-1\)/);
  const pressed = css.match(/\.pb-format-btn\[aria-pressed="true"\]\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(pressed, /color-mix\(in srgb,\s*var\(--accent\)\s*var\(--tint\),\s*var\(--surface-raised\)\)/);
  assert.match(pressed, /color:\s*var\(--accent-text\)/);
});
