// The annotate editor over a picture, driven in jsdom: every tool, size and colour is a button with a name that Tab reaches,
// the pen's key picks the pen, its row shows the stroke selected and changes it, Delete takes it away whole, and no part
// or ring shows. (The pointer's work is in imageEditorBrowser.test.ts.)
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
  Node: dom.window.Node,
  KeyboardEvent: dom.window.KeyboardEvent,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const out = path.join(import.meta.dirname, "../node_modules/.cache/freehand-editor-test.mjs");
await build({
  stdin: {
    contents:
      'export { Dialog } from "./src/index.ts"; export { AnnotateEditor } from "./src/annotate/AnnotateEditor.tsx";',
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
const { Dialog, AnnotateEditor } = await import(pathToFileURL(out).href);
const { act, createElement: h, useState } = await import("react");
const { createRoot } = await import("react-dom/client");

type Mark = Record<string, unknown>;
let marks: Mark[] = [];
function Harness({ mode, start }: { mode: "parts" | "freehand"; start: Mark[] }) {
  const [m, setM] = useState<Mark[]>(start);
  marks = m;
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
      marks: m,
      onChange: setM,
      onUndo() {},
      canUndo: false,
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
const key = (k: string) =>
  act(async () => void document.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })));
const click = (el: HTMLElement) => act(async () => void el.click());

test("every tool, size and colour is a named button the keyboard reaches", async () => {
  const root = await mount("freehand", [
    {
      kind: "pen",
      points: [
        [1, 1],
        [50, 50],
      ],
    },
  ]);
  await key("p");
  assert.equal($$(".shot-tool[aria-pressed=true]")[0].textContent, "PenP");
  const keys = [...$$(".shot-tools button"), ...$$(".shot-options button")];
  assert.equal($$(".shot-tool").length, 10);
  assert.equal($$(".shot-pen-size").length, 3);
  assert.equal($$(".shot-pen-color").length, 5);
  for (const b of keys) {
    assert.ok(name(b), `a button has no name: ${b.outerHTML}`);
    assert.ok(b.tabIndex >= 0 && b.tagName === "BUTTON", `${name(b)} is reached with Tab`);
  }
  assert.deepEqual($$(".shot-pen-size, .shot-pen-color").map(name), [
    "Small pen",
    "Medium pen",
    "Large pen",
    "Accent colour",
    "Red colour",
    "Gold colour",
    "Teal colour",
    "Ink colour",
  ]);
  await act(async () => root.unmount());
});

test("the pen's row changes the stroke selected, in one step, and Delete takes it away whole", async () => {
  const root = await mount("freehand", [
    {
      kind: "pen",
      points: [
        [1, 1],
        [50, 50],
      ],
      color: "red",
    },
    { kind: "box", rect: [5, 5, 10, 10] },
  ]);
  assert.equal($$(".shot-opts").length, 0, "no pen row with the Select tool and nothing selected");
  await click($$(".shot-mark-head")[0]);
  assert.equal(
    $$(".shot-pen-color[aria-pressed=true]")[0].getAttribute("data-color"),
    "red",
    "it shows the stroke's colour",
  );
  await click($$(".shot-pen-size")[2]);
  await click($$(".shot-pen-color")[3]);
  assert.deepEqual(marks[0], {
    kind: "pen",
    points: [
      [1, 1],
      [50, 50],
    ],
    color: "teal",
    size: "large",
  });
  await click($$(".shot-pen-color")[0]);
  await click($$(".shot-pen-size")[1]);
  assert.deepEqual(
    marks[0],
    {
      kind: "pen",
      points: [
        [1, 1],
        [50, 50],
      ],
    },
    "the defaults are not written",
  );
  await key("Delete");
  assert.deepEqual(marks, [{ kind: "box", rect: [5, 5, 10, 10] }]);
  await act(async () => root.unmount());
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
