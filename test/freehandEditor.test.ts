// The annotate editor driven in jsdom, as a screenshot's and as a picture's: every tool places its mark by hand in both;
// with Ctrl held a screenshot's Box, Focus, Redact and Crop take the part under the pointer, which shows while the key is
// down, and the arrow keys and Enter take one without a mouse; Select moves and resizes what is there; every tool, size
// and the colour key is a button with a name that Tab reaches; the pen's row is for the next stroke, or says "Selected
// stroke" and changes that stroke, one step of undo each; Delete takes a stroke away whole; the strokes of a run fold into
// one line. (The pointer's own work, the wheel and the pixels are in the Chromium tests: imageEditorBrowser.test.ts,
// colorWheelBrowser.test.ts, screenshotBrowser.test.ts.)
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
/** A screenshot's two parts: a panel, and a button away from it. */
const PARTS = [
  { anchor: { label: "Files" }, rect: [0, 0, 100, 100], tag: "section" },
  { anchor: { help: "run" }, rect: [300, 20, 60, 20], tag: "button" },
];
type Editor = "screenshot" | "picture";
function Harness({ mode, start }: { mode: Editor; start: Mark[] }) {
  const [hist, setHist] = useState(() => history(start));
  marks = hist.now;
  steps = hist.past.length;
  return h(
    Dialog,
    { title: "Edit", full: true, onClose() {} },
    h(AnnotateEditor, {
      app: "malachite",
      picture: mode === "picture",
      size: [400, 300],
      frame: { theme: "light", image: "x.png", boxes: {}, parts: mode === "screenshot" ? PARTS : [] },
      marks: hist.now,
      onChange: (m: Mark[]) => setHist((x: typeof hist) => commit(x, m)),
      onUndo: () => setHist(undo),
      canUndo: hist.past.length > 0,
    }),
  );
}
const mount = async (mode: Editor, start: Mark[] = []) => {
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
type Held = { ctrlKey?: boolean; shiftKey?: boolean };
const pointer = (type: string, x: number, y: number, held: Held = {}) =>
  new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y, ...held });
/** A press, the moves and the release on the image, all at once: a flick that is over before React has drawn it. The
 *  stage is as large as the image (jsdom lays nothing out), so a pointer's place is the image's. One point is a click. */
const drag = (pts: [number, number][], held: Held = {}) =>
  act(async () => {
    const img = document.querySelector(".shot-image")!;
    const all = pts.length > 1 ? pts : [pts[0], pts[0]];
    all.forEach(([x, y], i) =>
      img.dispatchEvent(
        pointer(i === 0 ? "pointerdown" : i === all.length - 1 ? "pointerup" : "pointermove", x, y, held),
      ),
    );
  });
/** The pointer on the image with no button down. */
const hover = (x: number, y: number, held: Held = {}) =>
  act(async () => void document.querySelector(".shot-image")!.dispatchEvent(pointer("pointermove", x, y, held)));
/** Ctrl going down or up, the pointer still. */
const ctrl = (down: boolean) =>
  act(async () => {
    const e = new KeyboardEvent(down ? "keydown" : "keyup", { key: "Control", ctrlKey: down, bubbles: true });
    document.body.dispatchEvent(e);
  });
/** A key pressed on the image, which the arrow keys walk the parts on. */
const onImage = (k: string) =>
  act(async () => {
    const img = document.querySelector(".shot-image")!;
    img.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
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
  const root = await mount("picture", [stroke("#d92d20")]);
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
  const root = await mount("picture", [stroke("#d92d20")]);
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
  const root = await mount("picture", [stroke("#d92d20"), { kind: "box", rect: [5, 5, 10, 10] }]);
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
  const again = await mount("picture", [stroke("#d92d20")]);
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
  const root = await mount("picture", [...run(2), box, ...run(4)]);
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
  const two = await mount("picture", run(3));
  assert.equal($$(".shot-marks .shot-mark").length, 1);
  await act(async () => two.unmount());
});

/** What one gesture with `tool` makes in an editor, with Ctrl held or not. */
const made = async (editor: Editor, tool: string, pts: [number, number][], held: Held = {}) => {
  const root = await mount(editor);
  await key(tool);
  await drag(pts, held);
  const got = marks;
  await act(async () => root.unmount());
  return got;
};

test("every tool places its mark by hand, the same in a screenshot and in a picture, over a part too", async () => {
  // each from a press inside Files (0..100) and, for the tools that drag, to a release outside it
  const hand: [string, [number, number][], Mark][] = [
    ["n", [[20, 30]], { kind: "number", n: 1, at: [20, 30] }],
    ["l", [[20, 30]], { kind: "letter", n: "A", at: [20, 30] }],
    ["t", [[20, 30]], { kind: "text", at: [20, 30], text: "Callout" }],
    [
      "a",
      [
        [20, 30],
        [200, 90],
        [220, 130],
      ],
      {
        kind: "arrow",
        points: [
          [20, 30],
          [220, 130],
        ],
      },
    ],
    [
      "b",
      [
        [20, 30],
        [220, 130],
      ],
      { kind: "box", rect: [20, 30, 200, 100] },
    ],
    [
      "f",
      [
        [20, 30],
        [220, 130],
      ],
      { kind: "focus", regions: [[20, 30, 200, 100]] },
    ],
    [
      "r",
      [
        [20, 30],
        [220, 130],
      ],
      { kind: "redact", rect: [20, 30, 200, 100] },
    ],
    [
      "c",
      [
        [20, 30],
        [220, 130],
      ],
      { kind: "crop", rect: [20, 30, 200, 100] },
    ],
  ];
  for (const editor of ["screenshot", "picture"] as const)
    for (const [tool, pts, want] of hand) assert.deepEqual(await made(editor, tool, pts), [want], `${editor} ${tool}`);
});

test("Ctrl and a click: Box, Focus, Redact and Crop take the part; the small tools do as without it", async () => {
  const on = { label: "Files" };
  const held = { ctrlKey: true };
  assert.deepEqual(await made("screenshot", "b", [[20, 30]], held), [{ kind: "box", on }]);
  assert.deepEqual(await made("screenshot", "f", [[20, 30]], held), [{ kind: "focus", on: [on] }]);
  assert.deepEqual(await made("screenshot", "r", [[20, 30]], held), [{ kind: "redact", on }]);
  assert.deepEqual(await made("screenshot", "c", [[20, 30]], held), [{ kind: "crop", on }]);
  for (const tool of ["n", "l", "t"])
    assert.deepEqual(
      await made("screenshot", tool, [[20, 30]], held),
      await made("screenshot", tool, [[20, 30]]),
      tool,
    );
  assert.deepEqual(await made("screenshot", "a", [[20, 30]], held), [], "a click with the arrow draws none");
  const to: [number, number][] = [
    [20, 30],
    [320, 30],
  ];
  assert.deepEqual(await made("screenshot", "a", to, held), [{ kind: "arrow", points: to }], "its ends by hand");
  // without the key, a click with a tool that takes an area draws nothing, and says what it wants
  for (const tool of ["b", "f", "r", "c"]) assert.deepEqual(await made("screenshot", tool, [[20, 30]]), [], tool);
  // a picture has no parts to take
  assert.deepEqual(await made("picture", "b", [[20, 30]], held), []);
});

test("the part under the pointer shows while Ctrl is down, and only for the tools that take one", async () => {
  const root = await mount("screenshot");
  const shown = () => $$(".shot-hover-name b").map((b) => b.textContent);
  await key("b");
  await hover(20, 30);
  assert.deepEqual(shown(), [], "no ring without the key");
  await ctrl(true); // the pointer doesn't move
  assert.deepEqual(shown(), ["Files"]);
  assert.equal($$(".shot-hover").length, 1);
  await ctrl(false);
  assert.deepEqual(shown(), [], "gone as soon as the key is let go");
  await ctrl(true);
  await hover(330, 30, { ctrlKey: true });
  assert.deepEqual(shown(), ["run"]);
  await act(async () => void window.dispatchEvent(new dom.window.Event("blur")));
  assert.deepEqual(shown(), [], "a window left with the key down doesn't keep it");
  for (const tool of ["v", "n", "l", "t", "a", "p"]) {
    await key(tool);
    await hover(20, 30);
    await ctrl(true);
    assert.deepEqual(shown(), [], tool);
    assert.equal($$(".shot-key-note").length, 0, `${tool}: no word about the key`);
    await ctrl(false);
  }
  for (const tool of ["b", "f", "r", "c"]) {
    await key(tool);
    assert.equal($$(".shot-key-note")[0]?.textContent, "Hold Ctrl to mark a part of the app", tool);
  }
  await act(async () => root.unmount());
  const pic = await mount("picture");
  await key("b");
  await hover(20, 30);
  await ctrl(true);
  assert.equal($$(".shot-hover, .shot-hover-name, .shot-key-note, .shot-waiting").length, 0);
  assert.doesNotMatch(document.body.textContent ?? "", /part/i);
  assert.match(document.body.textContent ?? "", /No marks yet\. Pick a tool, then draw on the image\./);
  await act(async () => pic.unmount());
});

test("without a mouse: the arrow keys on the image walk the parts and Enter takes one", async () => {
  const root = await mount("screenshot");
  const image = () => document.querySelector<HTMLElement>(".shot-image")!;
  await key("n");
  assert.equal(image().hasAttribute("tabindex"), false, "a number is not put on a part");
  await key("b");
  assert.equal(image().tabIndex, 0, "Tab reaches it");
  assert.equal(image().getAttribute("aria-label"), "Arrow keys choose a part of the app, Enter marks it");
  await onImage("ArrowRight");
  assert.equal($$(".shot-hover-name b")[0].textContent, "Files");
  assert.equal($$(".shot-hint")[0].textContent, 'label "Files"', "and it is said");
  await onImage("ArrowRight");
  assert.equal($$(".shot-hover-name b")[0].textContent, "run");
  await onImage("ArrowRight");
  assert.equal($$(".shot-hover-name b")[0].textContent, "Files", "round again");
  await onImage("End");
  await onImage("Enter");
  assert.deepEqual(marks, [{ kind: "box", on: { help: "run" } }]);
  await key("f");
  await onImage("Home");
  await onImage(" ");
  assert.deepEqual(marks[1], { kind: "focus", on: [{ label: "Files" }] });
  assert.equal(steps, 2);
  await act(async () => root.unmount());
});

test("Select moves every mark placed by hand, over a screenshot too; one on a part is then by hand", async () => {
  const root = await mount("screenshot", [
    stroke("#d92d20", {
      points: [
        [100, 200],
        [200, 200],
      ],
    }),
    { kind: "number", n: 1, at: [300, 200] },
    { kind: "number", n: 2, on: { label: "Files" }, place: "top-right" },
  ]);
  assert.equal($$(".shot-select").length, 0);
  // a quick flick: the press, one move and the release arrive together, before anything is drawn
  await drag([
    [150, 200],
    [170, 210],
    [190, 260],
  ]);
  assert.deepEqual(
    marks[0].points,
    [
      [140, 260],
      [240, 260],
    ],
    "moved by where it was let go, not by the last drawn move",
  );
  assert.equal($$(".shot-select").length, 1, "the picked stroke has its line");
  assert.equal($$(".shot-opts .shot-label")[0]?.textContent, "Selected stroke");
  await drag([
    [300, 200],
    [350, 250],
  ]);
  assert.deepEqual(marks[1], { kind: "number", n: 1, at: [350, 250] });
  // the number on Files' corner is dragged off it
  await drag([
    [100, 0],
    [130, 40],
  ]);
  assert.deepEqual(marks[2], { kind: "number", n: 2, at: [130, 40] });
  assert.equal(steps, 3);
  assert.equal($$(".shot-image .mark-pen-edge").length, 1, "the thin edge is a screenshot's");
  await act(async () => root.unmount());
  const pic = await mount("picture", [stroke("#d92d20")]);
  assert.equal($$(".shot-image .mark-pen").length, 1);
  assert.equal($$(".shot-image .mark-pen-edge").length, 0, "no edge on a picture");
  await act(async () => pic.unmount());
});

test("Select's handles: an arrow's ends and middle are dragged; an area has the box's handles", async () => {
  const root = await mount("picture", [
    {
      kind: "arrow",
      points: [
        [50, 50],
        [250, 50],
      ],
    },
  ]);
  await drag([[150, 50]]);
  assert.equal($$(".shot-end").length, 3);
  await drag([
    [250, 50],
    [250, 150],
  ]);
  assert.deepEqual(marks[0].points, [
    [50, 50],
    [250, 150],
  ]);
  await drag([
    [150, 100],
    [150, 200],
  ]);
  assert.deepEqual(marks[0], {
    kind: "arrow",
    points: [
      [50, 50],
      [150, 200],
      [250, 150],
    ],
    smooth: true,
  });
  assert.equal(steps, 2);
  await act(async () => root.unmount());
  const boxed = await mount("screenshot", [{ kind: "box", on: { label: "Files" } }]);
  await click($$(".shot-mark")[0]);
  const handle = $$(".shot-crop.mark-box .h.se")[0];
  assert.equal($$(".shot-crop.mark-box .h").length, 8);
  assert.equal(
    $$(".shot-crop.mark-box")[0].getAttribute("aria-label"),
    "Box: the handles resize it, arrow keys move it",
  );
  // pressed and let go: still on its part
  await act(async () => {
    handle.dispatchEvent(pointer("pointerdown", 100, 100));
    window.dispatchEvent(pointer("pointerup", 100, 100));
  });
  assert.deepEqual(marks[0], { kind: "box", on: { label: "Files" } });
  await act(async () => {
    $$(".shot-crop.mark-box .h.se")[0].dispatchEvent(pointer("pointerdown", 100, 100));
    window.dispatchEvent(pointer("pointerup", 140, 130));
  });
  assert.deepEqual(marks[0], { kind: "box", rect: [0, 0, 140, 130] });
  assert.equal(steps, 1);
  await act(async () => boxed.unmount());
});

test("Crop shows its ratios, its size and the box with its handles and an arrow-key name", async () => {
  const root = await mount("picture");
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
  const root = await mount("picture", four());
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
  const root = await mount("picture", four());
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
  const root = await mount("picture", four());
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
  const root = await mount("picture", [{ kind: "box", rect: [5, 5, 10, 10] }, line(1), line(2), line(3)]);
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
