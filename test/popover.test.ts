// A popover anchored to a key (paperboat-ui#159): it floats out to the page (a portal, fixed), so a notch's or a
// card's scroll never clips it. Below or above its key, its start or end edge on the key's, flipped to the side with
// room and held inside the window; placed in the page's own px at interface scale. A press outside, Esc, a wheel
// elsewhere, a scroll that moves its key, or a resize closes it. The placement is the one the kit's Select uses. Driven in jsdom.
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
const out = path.join(import.meta.dirname, "../node_modules/.cache/popover-test.mjs");
await build({
  stdin: {
    contents:
      'export { Popover, placeFloat } from "./src/dialogs/Popover.tsx"; export { Popover as RootPopover } from "./src/index.ts";',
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
const { Popover, placeFloat, RootPopover } = await import(pathToFileURL(out).href);
const { act, createElement: h, createRef } = await import("react");
const { createRoot } = await import("react-dom/client");
assert.equal(RootPopover, Popover, "exported from the kit's root");

const VIEW = { width: 1000, height: 700 };
const key = { top: 300, bottom: 324, left: 400, right: 424 };

test("below its key, its start on the key's start, 6 px apart", () => {
  assert.deepEqual(placeFloat(key, { width: 200, height: 100 }, VIEW), { side: "below", top: 330, left: 400 });
});

test("align end: its right edge on the key's right edge", () => {
  assert.equal(placeFloat(key, { width: 200, height: 100 }, VIEW, { align: "end" }).left, 224);
});

test("above when asked, or when below has no room and above has more", () => {
  assert.deepEqual(placeFloat(key, { width: 200, height: 100 }, VIEW, { side: "above" }), {
    side: "above",
    top: 194,
    left: 400,
  });
  const low = { top: 640, bottom: 664, left: 400, right: 424 };
  assert.equal(
    placeFloat(low, { width: 200, height: 100 }, VIEW).side,
    "above",
    "no room under a key at the window's foot",
  );
  const high = { top: 20, bottom: 44, left: 400, right: 424 };
  assert.equal(
    placeFloat(high, { width: 200, height: 100 }, VIEW, { side: "above" }).side,
    "below",
    "no room over a key at the window's top",
  );
});

test("taller than either side: the side with more room, capped to it (room), so its list scrolls", () => {
  const p = placeFloat(key, { width: 200, height: 600 }, VIEW);
  assert.equal(p.side, "below");
  assert.equal(p.room, 700 - 324 - 6 - 8);
  assert.equal(p.top, 330);
  const up = placeFloat({ ...key, top: 500, bottom: 524 }, { width: 200, height: 600 }, VIEW);
  assert.deepEqual(up, { side: "above", room: 500 - 6 - 8, top: 8, left: 400 });
});

test("held inside the window, 8 px from its edges", () => {
  assert.equal(
    placeFloat({ top: 300, bottom: 324, left: 900, right: 924 }, { width: 200, height: 100 }, VIEW).left,
    792,
  );
  assert.equal(
    placeFloat({ top: 300, bottom: 324, left: 0, right: 24 }, { width: 200, height: 100 }, VIEW, { align: "end" }).left,
    8,
  );
});

type Rect = { top: number; bottom: number; left: number; right: number; width: number; height: number };
const rect = (r: Omit<Rect, "width" | "height">, width = r.right - r.left, height = r.bottom - r.top): Rect => ({
  ...r,
  width,
  height,
});

async function open(props: Record<string, unknown> = {}, zoom = 1) {
  Object.defineProperty(dom.window, "innerWidth", { value: VIEW.width, configurable: true });
  Object.defineProperty(dom.window, "innerHeight", { value: VIEW.height, configurable: true });
  document.documentElement.style.zoom = zoom === 1 ? "" : String(zoom);
  dom.window.HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    // the key at (400, 300) on screen, the popover 200 × 100 on screen
    return (
      this.classList.contains("pop-float") ? rect({ top: 0, bottom: 100, left: 0, right: 200 }) : rect(key)
    ) as DOMRect;
  };
  const host = document.getElementById("r")!;
  const root = createRoot(host);
  const anchor = createRef<HTMLButtonElement>();
  let closed = 0;
  const onClose = () => {
    closed++;
  };
  await act(async () =>
    root.render(
      h(
        "div",
        null,
        h("button", { ref: anchor, type: "button" }, "⋯"),
        h(
          Popover,
          { anchor, label: "More", onClose, ...props },
          h("button", { type: "button", className: "in" }, "Loop"),
        ),
      ),
    ),
  );
  const pop = document.body.querySelector<HTMLElement>(".pop-float")!;
  return { root, host, pop, anchor, closed: () => closed };
}

test("it floats out to the page: a portal on <body>, a group named for what it holds, placed below its key", async () => {
  const { root, host, pop } = await open();
  assert.ok(pop, "drawn");
  assert.ok(!host.contains(pop), "not inside the tree it was opened from");
  assert.equal(pop.parentElement, document.body);
  assert.match(pop.className, /\bpopover\b/);
  assert.equal(pop.getAttribute("role"), "group");
  assert.equal(pop.getAttribute("aria-label"), "More");
  assert.equal(pop.style.top, "330px");
  assert.equal(pop.style.left, "400px");
  assert.equal(pop.style.visibility, "", "shown once placed");
  await act(async () => root.unmount());
});

test("at interface scale it is placed in the page's own px", async () => {
  const { root, pop } = await open({ align: "end" }, 1.25);
  assert.equal(pop.style.top, `${330 / 1.25}px`);
  assert.equal(pop.style.left, `${224 / 1.25}px`);
  await act(async () => root.unmount());
});

test("bare: only the float, for a Menu or a list that draws its own box", async () => {
  const { root, pop } = await open({ bare: true });
  assert.doesNotMatch(pop.className, /\bpopover\b/);
  assert.equal(pop.getAttribute("role"), null);
  await act(async () => root.unmount());
});

test("Esc, a press outside, a wheel elsewhere, a scroll that moves its key, or a resize close it; a press in it or on its key doesn't", async () => {
  const { root, pop, anchor, closed } = await open();
  const press = (el: Element) =>
    act(async () => {
      el.dispatchEvent(new dom.window.PointerEvent("pointerdown", { bubbles: true, button: 0 }));
    });
  await press(pop.querySelector(".in")!);
  await press(anchor.current!);
  assert.equal(closed(), 0, "inside, and its key (whose own click toggles it)");
  await press(document.getElementById("r")!);
  assert.equal(closed(), 1, "a press outside");
  await act(async () => {
    document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  assert.equal(closed(), 2, "Esc");
  await act(async () => {
    pop.dispatchEvent(new dom.window.Event("scroll"));
  });
  assert.equal(closed(), 2, "its own list scrolling");
  const log = document.body.appendChild(document.createElement("pre"));
  await act(async () => {
    log.dispatchEvent(new dom.window.Event("scroll"));
  });
  assert.equal(closed(), 2, "a log scrolling itself elsewhere: its key stays put");
  log.remove();
  await act(async () => {
    document.getElementById("r")!.dispatchEvent(new dom.window.Event("scroll"));
  });
  assert.equal(closed(), 3, "a scroll that moves its key: it would be left where it opened");
  const menu = document.body.appendChild(Object.assign(document.createElement("div"), { className: "select-float" }));
  await act(async () => {
    menu.dispatchEvent(new dom.window.WheelEvent("wheel", { bubbles: true }));
  });
  assert.equal(closed(), 3, "a wheel in a Select's menu opened from it");
  menu.remove();
  await act(async () => {
    document.getElementById("r")!.dispatchEvent(new dom.window.WheelEvent("wheel", { bubbles: true }));
  });
  assert.equal(closed(), 4, "a wheel elsewhere");
  await act(async () => {
    dom.window.dispatchEvent(new dom.window.Event("resize"));
  });
  assert.equal(closed(), 5, "a resize");
  await act(async () => root.unmount());
});

test("keys pressed in it stay in it: a canvas or notch it was opened from doesn't get them", async () => {
  let reached = 0;
  const host = document.getElementById("r")!,
    root = createRoot(host),
    anchor = createRef<HTMLButtonElement>();
  await act(async () =>
    root.render(
      h(
        "div",
        {
          onKeyDown: () => {
            reached++;
          },
        },
        h("button", { ref: anchor, type: "button" }, "⋯"),
        h(Popover, { anchor, label: "More", onClose: () => {} }, h("input", { className: "in" })),
      ),
    ),
  );
  await act(async () => {
    document.body
      .querySelector(".pop-float .in")!
      .dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  });
  assert.equal(reached, 0);
  await act(async () => root.unmount());
});

test("a popover taller than its room keeps its padding and border inside it: border-box, capped to --float-room", () => {
  const css = readFileSync(path.join(import.meta.dirname, "../src/ui.css"), "utf8");
  const rule = css.match(/\.popover\.pop-float\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(rule, /box-sizing:\s*border-box/, "else its 10 px padding and 1 px border run 22 px past the window");
  assert.match(rule, /max-height:\s*var\(--float-room/);
});
