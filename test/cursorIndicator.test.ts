// CursorIndicator and its pure placement model: anchored ~5 px below the caret, flips above when clipped,
// clamps inside the viewport and optional bounds, scales with interface zoom, never steals pointer events,
// and routes optional announcements to a visually-hidden polite live region.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import {
  CURSOR_GAP,
  CURSOR_MARGIN,
  normalizeCursorAnchor,
  placeCursor,
  resolveCursorBadges,
} from "../src/dialogs/cursorIndicatorModel.ts";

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

const out = path.join(import.meta.dirname, "../node_modules/.cache/cursor-indicator-test.mjs");
await build({
  stdin: {
    contents:
      'export { CursorIndicator } from "./src/dialogs/CursorIndicator.tsx"; export { CursorIndicator as RootCursorIndicator, placeCursor as RootPlaceCursor } from "./src/index.ts";',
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
const { CursorIndicator, RootCursorIndicator } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

assert.equal(RootCursorIndicator, CursorIndicator, "CursorIndicator is exported from @paperboatlab/ui root");

const VIEW = { width: 1000, height: 700 };

test("normalizeCursorAnchor normalizes points and inverted rects", () => {
  assert.deepEqual(normalizeCursorAnchor({ x: 120, y: 240 }), { top: 240, bottom: 240, left: 120, right: 120 });
  assert.deepEqual(normalizeCursorAnchor({ top: 300, bottom: 280, left: 410, right: 400 }), {
    top: 280,
    bottom: 300,
    left: 400,
    right: 410,
  });
});

test("resolveCursorBadges prefers explicit badges, falls back to shorthand label + glyphStyle", () => {
  assert.deepEqual(resolveCursorBadges(), []);
  assert.deepEqual(resolveCursorBadges("BI", "bold-italic"), [{ id: "BI", label: "BI", style: "bold-italic" }]);
  const custom = [
    { id: "b", label: "B", style: "bold" as const },
    { id: "i", label: "I", style: "italic" as const },
  ];
  assert.equal(resolveCursorBadges("ignored", "mono", custom), custom);
});

test("placeCursor anchors CURSOR_GAP (5 px) below and centered by default", () => {
  const caret = { top: 200, bottom: 220, left: 400, right: 402 };
  assert.deepEqual(placeCursor(caret, { width: 24, height: 20 }, VIEW), {
    side: "below",
    top: 220 + CURSOR_GAP,
    left: 401 - 12,
  });
});

test("placeCursor supports start/end alignment and flips above when clipped near bottom edge", () => {
  const caret = { top: 200, bottom: 220, left: 400, right: 402 };
  assert.equal(placeCursor(caret, { width: 24, height: 20 }, VIEW, { align: "start" }).left, 400);
  assert.equal(placeCursor(caret, { width: 24, height: 20 }, VIEW, { align: "end" }).left, 378);

  const nearBottom = { top: 660, bottom: 680, left: 400, right: 402 };
  assert.deepEqual(placeCursor(nearBottom, { width: 24, height: 20 }, VIEW), {
    side: "above",
    top: 660 - CURSOR_GAP - 20,
    left: 389,
  });

  const nearTop = { top: 10, bottom: 30, left: 400, right: 402 };
  assert.equal(placeCursor(nearTop, { width: 24, height: 20 }, VIEW, { side: "above" }).side, "below");
});

test("placeCursor clamps inside viewport and optional bounds", () => {
  const edge = { top: 200, bottom: 220, left: 995, right: 997 };
  assert.equal(placeCursor(edge, { width: 40, height: 20 }, VIEW).left, VIEW.width - CURSOR_MARGIN - 40);

  const bounds = { top: 100, bottom: 300, left: 100, right: 400 };
  const nearBoundBottom = { top: 270, bottom: 288, left: 390, right: 392 };
  const placed = placeCursor(nearBoundBottom, { width: 32, height: 20 }, VIEW, { bounds });
  assert.equal(placed.side, "above", "flips above when clipped by bounds bottom");
  assert.equal(placed.top, 270 - CURSOR_GAP - 20);
  assert.equal(placed.left, 400 - CURSOR_MARGIN - 32, "clamped inside bounds right edge");
});

async function renderIndicator(props: Record<string, unknown>, { zoom = 1, width = 24, height = 20 } = {}) {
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
  await act(async () => root.render(h(CursorIndicator, props)));
  return { root, host };
}

test("CursorIndicator portals to document.body, applies tone/style/hint, and handles zoom", async () => {
  const { root, host } = await renderIndicator(
    {
      anchor: { top: 200, bottom: 220, left: 400, right: 402 },
      label: "BI",
      glyphStyle: "bold-italic",
      hint: "Bold Italic",
    },
    { zoom: 1.25, width: 24, height: 20 },
  );
  const chip = document.body.querySelector<HTMLElement>(".pb-cursor-indicator")!;
  assert.ok(chip, "chip rendered");
  assert.equal(chip.parentElement, document.body, "portaled to body");
  assert.ok(!host.contains(chip), "not inside host container");
  assert.equal(chip.getAttribute("aria-hidden"), "true");
  assert.match(chip.className, /\baccent\b/);
  assert.equal(chip.dataset.side, "below");
  assert.equal(chip.style.top, `${225 / 1.25}px`);
  assert.equal(chip.style.left, `${389 / 1.25}px`);
  const badge = chip.querySelector<HTMLElement>(".pb-cursor-badge")!;
  assert.equal(badge.textContent, "BI");
  assert.match(badge.className, /\bbold-italic\b/);
  assert.equal(chip.querySelector(".pb-cursor-hint")?.textContent, "Bold Italic");
  await act(async () => root.unmount());
});

test("CursorIndicator supports multi-badges, inline portal=false, visibility gating, and polite live announce", async () => {
  const { root, host } = await renderIndicator({
    anchor: { x: 100, y: 120 },
    badges: [
      { id: "b", label: "B", style: "bold" },
      { id: "s", label: "S", style: "strike", active: false },
    ],
    tone: "neutral",
    portal: false,
    announce: "Bold active",
  });
  const chip = host.querySelector<HTMLElement>(".pb-cursor-indicator")!;
  assert.ok(chip, "rendered inline when portal=false");
  assert.match(chip.className, /\bneutral\b/);
  const badges = [...chip.querySelectorAll<HTMLElement>(".pb-cursor-badge")];
  assert.deepEqual(
    badges.map((b) => b.textContent),
    ["B", "S"],
  );
  assert.match(badges[1].className, /\binactive\b/);

  const live = host.querySelector<HTMLElement>(".pb-cursor-live")!;
  assert.equal(live.getAttribute("aria-live"), "polite");
  assert.equal(live.getAttribute("role"), null, "no competing role=status");
  assert.equal(live.textContent, "Bold active");

  await act(async () =>
    root.render(h(CursorIndicator, { anchor: { x: 100, y: 120 }, label: "B", visible: false, portal: false })),
  );
  assert.equal(host.querySelector(".pb-cursor-indicator"), null, "hidden when visible=false");

  await act(async () => root.render(h(CursorIndicator, { anchor: null, label: "B", portal: false })));
  assert.equal(host.querySelector(".pb-cursor-indicator"), null, "hidden when anchor=null");
  await act(async () => root.unmount());
});

test("CursorIndicator CSS uses semantic tokens, 20 px height, pointer-events: none, and --z-overlay", () => {
  const css = readFileSync(path.join(import.meta.dirname, "../src/ui.css"), "utf8");
  const base = css.match(/\.pb-cursor-indicator\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(base, /position:\s*fixed/);
  assert.match(base, /z-index:\s*var\(--z-overlay\)/);
  assert.match(base, /pointer-events:\s*none/);
  assert.match(base, /user-select:\s*none/);
  assert.match(base, /height:\s*20px/);
  assert.match(base, /var\(--motion\)/);
  const accent = css.match(/\.pb-cursor-indicator\.accent\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(accent, /color-mix\(in srgb,\s*var\(--accent\)\s*var\(--tint\),\s*var\(--surface-raised\)\)/);
  assert.match(accent, /color:\s*var\(--accent-text\)/);
});
