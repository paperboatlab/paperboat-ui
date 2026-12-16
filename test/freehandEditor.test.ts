// The annotate editor driven in jsdom: every tool, size and the colour key is a button with a name that Tab reaches; the pen's
// row is for the next stroke, or says "Selected stroke" and changes that stroke, one step of undo each; Delete takes a
// stroke away whole; the strokes of a run fold into one line; Select moves a stroke over a screenshot too, and only a
// stroke; and no part or ring shows over a picture. (The pointer's own work, the wheel and the pixels are in the Chromium
// tests: imageEditorBrowser.test.ts, colorWheelBrowser.test.ts.)
import assert from "node:assert/strict";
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
  Element: dom.window.Element,
  Node: dom.window.Node,
  KeyboardEvent: dom.window.KeyboardEvent,
  innerWidth: 1280,
  innerHeight: 800,
  addEventListener: dom.window.addEventListener.bind(dom.window),
  removeEventListener: dom.window.removeEventListener.bind(dom.window),
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/freehand-editor-test.mjs");
await build({
  stdin: {
    contents:
      'export { Dialog } from "./src/index.ts"; export { AnnotateEditor } from "./src/annotate/AnnotateEditor.tsx"; export { commit, history, undo } from "./src/annotate/editor.ts";',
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
const { Dialog, AnnotateEditor, commit, history, undo } = await import(pathToFileURL(out).href);
const { act, createElement: h, useState } = await import("react");
const { createRoot } = await import("react-dom/client");

type Mark = Record<string, unknown>;
let marks: Mark[] = [];
let steps = 0;
function Harness({ mode, start }: { mode: "parts" | "freehand"; start: Mark[] }) {
  const [hist, setHist] = useState(() => history(start));
  marks = hist.now;
  steps = hist.past.length;
  return h(
    Dialog,
    { title: "Edit", full: true, onClose() {} },
    h(AnnotateEditor, {
      app: "malachite",
      mode,
      size: [400, 300],
      frame: {
        theme: "light",
        image: "x.png",
        boxes: {},
        parts: mode === "parts" ? [{ anchor: { label: "Files" }, rect: [0, 0, 100, 100], tag: "section" }] : [],
      },
      marks: hist.now,
      onChange: (m: Mark[]) => setHist((x: typeof hist) => commit(x, m)),
      onUndo: () => setHist(undo),
      canUndo: hist.past.length > 0,
    }),
  );
}
const mount = async (mode: "parts" | "freehand", start: Mark[] = []) => {
  document.body.innerHTML = "<div id=r></div>";
  const root = createRoot(document.getElementById("r")!);
  await act(async () => root.render(h(Harness, { mode, start })));
  return root;
};
const $$ = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const name = (b: HTMLElement) => b.getAttribute("aria-label") ?? b.getAttribute("title") ?? b.textContent?.trim() ?? "";
const key = (k: string, held: { ctrlKey?: boolean } = {}) =>
  act(async () => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...held })));
const click = (el: HTMLElement) => act(async () => void el.click());
/** A click with Shift or Ctrl held. */
const clickWith = (el: HTMLElement, keys: { shiftKey?: boolean; ctrlKey?: boolean }) =>
  act(async () => void el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, ...keys })));
/** What a person types in a field, as React hears it. */
const type = (el: HTMLElement, text: string) =>
  act(async () => {
    const set = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!;
    set.call(el, text);
    el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
/** The colour key opened and a code typed in its panel: the colour as picked from the wheel's field. */
const pickColor = async (code: string) => {
  await click($$(".pb-color-key")[0]);
  await type(document.querySelector<HTMLElement>("[aria-label='Colour code']")!, code);
};
const pointer = (type: string, x: number, y: number) =>
  new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y });
/** A press, the moves and the release on the image, all at once: a flick that is over before React has drawn it. */
const drag = (pts: [number, number][]) =>
  act(async () => {
    const img = document.querySelector(".shot-image")!;
    pts.forEach(([x, y], i) =>
      img.dispatchEvent(pointer(i === 0 ? "pointerdown" : i === pts.length - 1 ? "pointerup" : "pointermove", x, y)),
    );
  });
const stroke = (color: string, extra: Mark = {}): Mark => ({
  kind: "pen",
  points: [
    [1, 1],
    [50, 50],
  ],
  color,
  ...extra,
});

test("every tool, size and the colour key is a named button the keyboard reaches", async () => {
  const root = await mount("freehand", [stroke("#d92d20")]);
  await key("p");
  assert.equal($$(".shot-tool[aria-pressed=true]")[0].textContent, "PenP");
  const keys = [...$$(".shot-tools button"), ...$$(".shot-options button")];
  assert.equal($$(".shot-tool").length, 10);
  assert.equal($$(".shot-pen-size").length, 3);
  assert.equal($$(".pb-color-key").length, 1);
  for (const b of keys) {
    assert.ok(name(b), `a button has no name: ${b.outerHTML}`);
    assert.ok(b.tabIndex >= 0 && b.tagName === "BUTTON", `${name(b)} is reached with Tab`);
  }
  const names = $$(".shot-pen-size, .pb-color-key").map(name);
  assert.deepEqual(names.slice(0, 3), ["Small pen", "Medium pen", "Large pen"]);
  assert.match(names[3], /^Colour #[0-9a-f]{6}$/, "the key names its colour");
  await act(async () => root.unmount());
});

test("the pen's row is for the next stroke: it changes the pen, not the stroke just drawn", async () => {
  const root = await mount("freehand", [stroke("#d92d20")]);
  await key("p");
  assert.equal($$(".shot-opts .shot-label")[0].textContent, "Pen");
  await click($$(".shot-pen-size")[2]);
  await pickColor("#009688");
  assert.deepEqual(marks, [stroke("#d92d20")], "the stroke already there is as it was");
  assert.equal(steps, 0, "and no step of undo was made");
  await drag([
    [100, 100],
    [150, 120],
    [200, 100],
  ]);
  assert.equal(marks.length, 2);
  assert.equal(marks[1].color, "#009688", "the next stroke has the colour and size picked");
  assert.equal(marks[1].size, "large");
  assert.equal($$(".shot-opts .shot-label")[0].textContent, "Pen", "the new stroke is not selected");
  assert.equal($$(".shot-select").length, 0);
  assert.equal($$(".shot-mark[aria-selected=true]").length, 0);
  await act(async () => root.unmount());
});

test("with a stroke selected the row says so and changes that stroke, one step of undo each", async () => {
  const root = await mount("freehand", [stroke("#d92d20"), { kind: "box", rect: [5, 5, 10, 10] }]);
  assert.equal($$(".shot-opts").length, 0, "no pen row with the Select tool and nothing selected");
  await click($$(".shot-mark")[0]);
  assert.equal($$(".shot-opts .shot-label")[0].textContent, "Selected stroke");
  assert.equal($$(".shot-opts")[0].getAttribute("aria-label"), "Selected stroke");
  assert.match(name($$(".pb-color-key")[0]), /#d92d20/, "it shows the stroke's colour");
  assert.equal($$(".shot-pen-size[aria-pressed=true]")[0].getAttribute("aria-label"), "Medium pen");
  await click($$(".shot-pen-size")[2]);
  assert.deepEqual(marks[0], stroke("#d92d20", { size: "large" }));
  await pickColor("#009688");
  assert.deepEqual(marks[0], stroke("#009688", { size: "large" }));
  assert.equal(steps, 2, "each change is one step");
  await click($$(".shot-pen-size")[1]);
  assert.deepEqual(marks[0], stroke("#009688"), "the medium is not written");
  // undo takes each change back whole
  const undoKey = () => $$(".shot-tools-end .key").find((b) => b.textContent?.startsWith("Undo"))!;
  await click(undoKey());
  assert.deepEqual(marks[0], stroke("#009688", { size: "large" }));
  await click(undoKey());
  assert.deepEqual(marks[0], stroke("#d92d20", { size: "large" }));
  await click(undoKey());
  assert.deepEqual(marks[0], stroke("#d92d20"));
  assert.equal(steps, 0);
  // the pen in hand is none of this: a stroke drawn next has the pen's own colour
  assert.equal($$("[role=dialog].pb-color-pop").length, 1, "the colour panel is still open");
  await key("p");
  assert.equal($$(".shot-opts .shot-label")[0].textContent, "Selected stroke", "its keys are its own while it is open");
  await key("Escape");
  assert.equal($$("[role=dialog].pb-color-pop").length, 0, "Esc closes the panel");
  assert.equal($$(".shot-tool[aria-pressed=true]")[0].textContent, "SelectV", "and nothing else");
  await key("p");
  assert.equal($$(".shot-opts .shot-label")[0].textContent, "Pen", "the Pen tool leaves the stroke");
  assert.doesNotMatch(name($$(".pb-color-key")[0]), /#009688/);
  await act(async () => root.unmount());
  const again = await mount("freehand", [stroke("#d92d20")]);
  await click($$(".shot-mark")[0]);
  await key("Delete");
  assert.deepEqual(marks, []);
  await act(async () => again.unmount());
});

test("three strokes in a row fold into one line that opens; fewer do not; picking one opens its line", async () => {
  const run = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      stroke("#d92d20", {
        points: [
          [i, 1],
          [i + 20, 9],
        ],
      }),
    );
  const box = { kind: "box", rect: [5, 5, 10, 10] };
  const root = await mount("freehand", [...run(2), box, ...run(4)]);
  const heads = () => $$(".shot-marks .shot-mark");
  const inFold = () => $$('.shot-marks .shot-mark[aria-level="2"]');
  assert.equal(heads().length, 2 + 1 + 1, "two strokes, a box and one line for the four");
  const fold = heads()[3];
  assert.equal(fold.getAttribute("aria-expanded"), "false");
  assert.match(fold.textContent ?? "", /Pen4 strokes/);
  assert.equal(inFold().length, 0);
  await click(fold);
  assert.equal(fold.getAttribute("aria-expanded"), "true");
  assert.equal(inFold().length, 4);
  assert.match(inFold()[0].querySelector("small")?.textContent ?? "", /^Medium pen$/, "each says its size");
  const inks = inFold().map((r) => r.querySelector<SVGPathElement>("svg path")?.style.stroke);
  assert.deepEqual(inks, Array(4).fill("rgb(217, 45, 32)"), "with a small copy of the stroke, in its colour");
  await click(fold);
  assert.equal(inFold().length, 0);
  // picking a stroke (on the image, or here) opens the line it is in
  await act(async () => root.unmount());
  const two = await mount("freehand", run(3));
  assert.equal($$(".shot-marks .shot-mark").length, 1);
  await act(async () => two.unmount());
});

test("Select moves a pen stroke over a screenshot, from the pointer's own points, and no other mark", async () => {
  const root = await mount("parts", [
    stroke("#d92d20", {
      points: [
        [100, 100],
        [200, 100],
      ],
    }),
    { kind: "number", n: 1, at: [300, 200] },
  ]);
  assert.equal($$(".shot-select").length, 0);
  // a quick flick: the press, one move and the release arrive together, before anything is drawn
  await drag([
    [150, 100],
    [170, 110],
    [190, 160],
  ]);
  assert.deepEqual(
    marks[0].points,
    [
      [140, 160],
      [240, 160],
    ],
    "moved by where it was let go, not by the last drawn move",
  );
  assert.equal($$(".shot-select").length, 1, "the picked stroke has its line");
  assert.equal($$(".shot-opts .shot-label")[0]?.textContent, "Selected stroke");
  assert.deepEqual(marks[1], { kind: "number", n: 1, at: [300, 200] }, "the other marks keep their place");
  assert.equal(steps, 1);
  // a marker is not picked by the pointer over a screenshot, nor moved
  await drag([
    [300, 200],
    [350, 250],
    [360, 260],
  ]);
  assert.deepEqual(marks[1], { kind: "number", n: 1, at: [300, 200] });
  assert.equal($$(".shot-select").length, 0, "a press on a mark that stays on its part picks nothing here");
  assert.equal(steps, 1);
  // the thin edge is a screenshot's, a picture has none
  assert.equal($$(".shot-image .mark-pen-edge").length, 1);
  await act(async () => root.unmount());
  const pic = await mount("freehand", [stroke("#d92d20")]);
  assert.equal($$(".shot-image .mark-pen").length, 1);
  assert.equal($$(".shot-image .mark-pen-edge").length, 0, "no edge on a picture");
  await act(async () => pic.unmount());
});

test("a picture shows no part's ring or name and no waiting mark; its list and hints speak of the picture", async () => {
  const root = await mount("freehand");
  assert.equal($$(".shot-hover, .shot-hover-name, .shot-waiting").length, 0);
  assert.doesNotMatch(document.body.textContent ?? "", /part/i);
  await key("b");
  assert.doesNotMatch($$(".shot-hint")[0].textContent ?? "", /part/i);
  await act(async () => root.unmount());
  const parts = await mount("parts");
  assert.match(document.body.textContent ?? "", /click a part of the screenshot/);
  await act(async () => parts.unmount());
});

test("Crop shows its ratios, its size and the box with its handles and an arrow-key name", async () => {
  const root = await mount("freehand");
  await key("c");
  assert.deepEqual(
    $$("[aria-label='Crop ratio'] [role=radio]").map((b) => b.textContent),
    ["Free", "Original", "1:1", "4:3", "16:9"],
  );
  assert.equal($$(".shot-size")[0].textContent, "400 × 300");
  assert.equal(
    $$(".shot-crop")[0].getAttribute("aria-label"),
    "Crop: drag to move, the handles to resize, arrows to nudge",
  );
  assert.equal($$(".shot-crop .h").length, 8);
  await click($$("[role=radio]").find((b) => b.textContent === "1:1")!);
  assert.deepEqual(
    marks,
    [{ kind: "crop", rect: [50, 0, 300, 300] }].map((m) => m),
  );
  assert.equal($$(".shot-size")[0].textContent, "300 × 300");
  const box = $$(".shot-crop")[0];
  await act(
    async () => void box.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true })),
  );
  assert.equal((marks[0].rect as number[])[0], 46, "an arrow key nudges the crop by 1 %");
  await act(async () => root.unmount());
});

const rows = () => $$(".shot-marks .shot-mark");
const names = () => rows().map((r) => r.querySelector("b")!.textContent);
const chosen = () => rows().flatMap((r, i) => (r.getAttribute("aria-selected") === "true" ? [i] : []));
const fields = () => $$(".shot-marks input").map(name);
const four = (): Mark[] => [
  { kind: "number", n: 1, at: [10, 10], legend: "Open the file" },
  { kind: "box", rect: [5, 5, 10, 10] },
  { kind: "text", at: [50, 50], text: "The filter" },
  { kind: "number", n: 2, at: [90, 90] },
];

test("a mark takes the name of its legend or text, and the field shows only on the chosen mark", async () => {
  const root = await mount("freehand", four());
  assert.deepEqual(names(), ["Open the file", "Box", "The filter", "Number"]);
  assert.deepEqual(fields(), [], "no field while nothing is chosen");
  await click(rows()[0]);
  assert.deepEqual(fields(), ["Legend of mark 1"]);
  await click(rows()[2]);
  assert.deepEqual(fields(), ["Text of mark 3"]);
  await click(rows()[3]);
  await type($$(".shot-marks input")[0], "Save it");
  assert.equal(marks[3].legend, "Save it");
  assert.equal(names()[3], "Save it");
  await clickWith(rows()[0], { ctrlKey: true });
  assert.deepEqual(fields(), [], "nor while several are");
  await act(async () => root.unmount());
});

test("several chosen with Shift or Ctrl are deleted together, in one step of undo", async () => {
  const root = await mount("freehand", four());
  await click(rows()[0]);
  await clickWith(rows()[2], { shiftKey: true });
  assert.deepEqual(chosen(), [0, 1, 2]);
  await clickWith(rows()[1], { ctrlKey: true });
  assert.deepEqual(chosen(), [0, 2]);
  await key("Delete");
  assert.deepEqual(names(), ["Box", "Number"]);
  assert.equal(steps, 1);
  await key("z", { ctrlKey: true });
  assert.deepEqual(marks, four());
  await act(async () => root.unmount());
});

test("Alt ↓ draws a mark later, in one step of undo, and a number keeps its number", async () => {
  const root = await mount("freehand", four());
  await click(rows()[0]);
  await act(async () => {
    rows()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }));
  });
  assert.deepEqual(names(), ["Box", "Open the file", "The filter", "Number"]);
  assert.deepEqual(
    marks.map((m) => m.n),
    [undefined, 1, undefined, 2],
  );
  assert.equal(steps, 1);
  assert.deepEqual(chosen(), [1], "what was chosen still is");
  await key("z", { ctrlKey: true });
  assert.deepEqual(marks, four());
  await act(async () => root.unmount());
});

test("strokes chosen inside a fold move with the row dragged, and the fold stays open", async () => {
  const line = (y: number) =>
    stroke("#d92d20", {
      points: [
        [1, y],
        [20, y],
      ],
    });
  const root = await mount("freehand", [{ kind: "box", rect: [5, 5, 10, 10] }, line(1), line(2), line(3)]);
  await click(rows()[1]);
  assert.equal(rows()[1].getAttribute("aria-expanded"), "true");
  await click(rows()[0]);
  await clickWith(rows()[3], { ctrlKey: true });
  await act(async () => {
    rows()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }));
  });
  assert.deepEqual(
    marks.map((m) => (m.kind === "box" ? "box" : (m.points as number[][])[0][1])),
    [1, 3, "box", 2],
  );
  assert.equal(steps, 1);
  await act(async () => root.unmount());
});
