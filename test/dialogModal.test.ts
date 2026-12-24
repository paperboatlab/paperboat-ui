// Dialog is modal (paperboat-ui#387, from Simplicial's Save results): Tab and Shift Tab stay inside the topmost dialog,
// the app's shortcuts (useShortcuts) and the browser's reload (Ctrl R, F5) are off while one is open, and a dialog can
// name the field that gets the focus first. Driven in jsdom.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><button id=behind>Behind</button><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  HTMLInputElement: dom.window.HTMLInputElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  Node: dom.window.Node,
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  IS_REACT_ACT_ENVIRONMENT: true,
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/dialog-modal-test.mjs");
await build({
  stdin: {
    contents:
      'export { Dialog, Key, useShortcuts, dialogOpen, Search, searchCommand, useFocusMode, Rail } from "./src/index.ts"; export { tabTarget } from "./src/dialogs/modal.ts"; export { useUndo } from "./src/canvas/undo.ts"; export { useCanvasHotkeys } from "./src/canvas/canvasHotkeys.ts"; export { Lightbox } from "./src/reader/Lightbox.tsx";',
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
const kit = await import(pathToFileURL(out).href);
const { Dialog, Key, useShortcuts, dialogOpen, Search, searchCommand, tabTarget } = kit;
const { act, createElement: h, useState } = await import("react");
const { createRoot } = await import("react-dom/client");

const host = document.getElementById("r")!;
const ran: string[] = [];
const commands = [
  { id: "run", label: "Run", menu: "m", group: "g", chord: { key: "r", ctrl: true }, run: () => ran.push("run") },
  { id: "save", label: "Save", menu: "m", group: "g", chord: { key: "s", ctrl: true }, run: () => ran.push("save") },
];
function Page({ shown, focus }: { shown: boolean; focus?: string }) {
  useShortcuts(commands);
  return shown
    ? h(
        Dialog,
        { title: "Save results", onClose: () => undefined, focus, actions: h(Key, { kind: "primary" }, "Save") },
        h("input", { name: "file", "aria-label": "File" }),
        h("input", { name: "hidden-one", "aria-label": "Skipped", hidden: true }),
        h("button", { disabled: true }, "Disabled"),
        h("button", { id: "last" }, "Last"),
      )
    : null;
}
const render = async (shown: boolean, focus?: string) => {
  await act(async () => root.render(h(Page, { shown, focus })));
};
const root = createRoot(host);
const press = (init: KeyboardEventInit, on: EventTarget = document.activeElement ?? document.body) => {
  const e = new dom.window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  on.dispatchEvent(e);
  return e;
};

test("Tab wraps from the last stop to the first, Shift Tab from the first to the last, skipping what is disabled or hidden", async () => {
  await render(true);
  // DOM order: Close (head), File, Last, Save; not the disabled button, nor the hidden field
  const order = [...document.querySelectorAll<HTMLElement>(".dialog input, .dialog button")].filter(
    (e) => !(e as HTMLButtonElement).disabled && !e.hidden,
  );
  assert.deepEqual(
    order.map((e) => e.getAttribute("aria-label") ?? e.textContent),
    ["Close", "File", "Last", "Save"],
  );
  order[order.length - 1].focus();
  const fwd = press({ key: "Tab" });
  assert.equal(fwd.defaultPrevented, true);
  assert.ok(document.activeElement === order[0], "from the last to the first");
  const back = press({ key: "Tab", shiftKey: true });
  assert.equal(back.defaultPrevented, true);
  assert.ok(document.activeElement === order[order.length - 1], "Shift Tab from the first to the last");
  order[1].focus();
  assert.equal(press({ key: "Tab" }).defaultPrevented, false, "in the middle the browser's own step stays inside");
});

test("Tab from the page behind comes in at the first (or last) stop", async () => {
  document.getElementById("behind")!.focus();
  press({ key: "Tab" });
  assert.ok(document.querySelector(".dialog")!.contains(document.activeElement));
});

test("the app's shortcuts and the browser's reload are off while a dialog is open", async () => {
  assert.equal(dialogOpen(), true);
  ran.length = 0;
  const reload = press({ key: "r", ctrlKey: true });
  const f5 = press({ key: "F5" });
  press({ key: "s", ctrlKey: true });
  assert.equal(reload.defaultPrevented, true, "the reload is the browser's: stopped");
  assert.equal(f5.defaultPrevented, true);
  assert.deepEqual(ran, [], "neither command ran");
  assert.equal(press({ key: "c", ctrlKey: true }).defaultPrevented, false, "copy stays the field's");
});

test("closed, the shortcuts and the reload are the page's again", async () => {
  await render(false);
  assert.equal(dialogOpen(), false);
  ran.length = 0;
  const reload = press({ key: "r", ctrlKey: true }, document.body);
  assert.deepEqual(ran, ["run"]);
  assert.equal(reload.defaultPrevented, true, "the command took it");
  assert.equal(press({ key: "F5" }, document.body).defaultPrevented, false, "no dialog: the browser's reload");
  assert.equal(press({ key: "Tab" }, document.body).defaultPrevented, false);
});

test("a dialog on a dialog: Tab stays in the topmost, and the shortcuts wait until both are closed", async () => {
  function Two({ both }: { both: boolean }) {
    useShortcuts(commands);
    return h(
      Dialog,
      { title: "Under", onClose: () => undefined, actions: h(Key, null, "Under key") },
      both ? h(Dialog, { title: "Over", onClose: () => undefined, actions: h(Key, null, "Over key") }) : null,
    );
  }
  await act(async () => root.render(h(Two, { both: true })));
  const over = [...document.querySelectorAll<HTMLElement>(".dialog-scrim")].at(-1)!;
  document.getElementById("behind")!.focus();
  press({ key: "Tab" });
  assert.ok(over.contains(document.activeElement), "the one over holds the focus");
  await act(async () => root.render(h(Two, { both: false })));
  assert.equal(dialogOpen(), true, "the one under is still open");
  await act(async () => root.render(null));
  assert.equal(dialogOpen(), false);
});

test("`focus` names the field that gets the focus first, its text selected; without it the first button does", async () => {
  await act(async () => root.render(null));
  await render(true, "input[name=file]");
  const file = document.querySelector<HTMLInputElement>("input[name=file]")!;
  assert.ok(document.activeElement === file, "the named field");
  await render(false);
  await render(true);
  assert.equal(document.activeElement?.tagName, "BUTTON");
  await render(false);
});

test("tabTarget: the ends wrap, the middle is the browser's", () => {
  assert.equal(tabTarget(["a", "b", "c"], "c", false), "a");
  assert.equal(tabTarget(["a", "b", "c"], "a", true), "c");
  assert.equal(tabTarget(["a", "b", "c"], "b", false), undefined);
  assert.equal(tabTarget(["a", "b", "c"], "x", false), "a");
  assert.equal(tabTarget(["a", "b", "c"], "x", true), "c");
  assert.equal(tabTarget([], "x", false), undefined);
  // the toasts' keys come after the dialog's own, wherever they stand in the page
  const toasts = ["t", "u"];
  assert.equal(tabTarget(["a", "b"], "a", false, toasts), undefined);
  assert.equal(tabTarget(["a", "b"], "b", false, toasts), "t");
  assert.equal(tabTarget(["a", "b"], "t", false, toasts), undefined);
  assert.equal(tabTarget(["a", "b"], "u", false, toasts), "a");
  assert.equal(tabTarget(["a", "b"], "t", true, toasts), "b");
  assert.equal(tabTarget(["a", "b"], "a", true, toasts), "u");
});

test("a Dialog whose only action before Cancel is red opens on Cancel, not on the red key or the ×", async () => {
  await act(async () =>
    root.render(
      h(Dialog, {
        title: "Replace the file?",
        onClose: () => undefined,
        actions: h("span", null, h(Key, { kind: "danger" }, "Replace"), h(Key, { shortcut: "Esc" }, "Cancel")),
      }),
    ),
  );
  assert.equal(
    document.activeElement?.textContent?.startsWith("Cancel"),
    true,
    `on ${document.activeElement?.outerHTML}`,
  );
  await act(async () => root.render(null));
});

test("the command search is a dialog like the others: F5 and the app's keys wait, Ctrl K still closes it", async () => {
  let toggled = 0;
  const app = [
    { id: "run", label: "Run", menu: "m", group: "g", chord: { key: "f5" }, run: () => ran.push("F5") },
    {
      id: "debug",
      label: "Debug",
      menu: "m",
      group: "g",
      chord: { key: "f5", ctrl: true },
      run: () => ran.push("dbg"),
    },
    searchCommand(() => toggled++),
  ];
  function App({ at }: { at?: { x: number; y: number } }) {
    useShortcuts(app);
    return h(Search, { items: [], onClose: () => undefined, at });
  }
  ran.length = 0;
  await act(async () => root.render(h(App, {})));
  assert.equal(dialogOpen(), true);
  assert.equal(document.querySelector(".search-box")?.getAttribute("aria-modal"), "true");
  assert.equal(press({ key: "F5" }).defaultPrevented, true, "nor the browser's reload");
  press({ key: "F5", ctrlKey: true });
  assert.deepEqual(ran, []);
  assert.equal(press({ key: "k", ctrlKey: true }).defaultPrevented, true);
  assert.equal(toggled, 1, "its own key reaches the app");
  await act(async () => root.render(null));
  assert.equal(dialogOpen(), false);
  // floating at the cursor (quick add) it dims nothing and is no dialog: the app's keys are the app's
  await act(async () => root.render(h(App, { at: { x: 10, y: 10 } })));
  assert.equal(dialogOpen(), false);
  press({ key: "F5" });
  assert.deepEqual(ran, ["F5"]);
  await act(async () => root.render(null));
});

test("keys with their own listeners wait too: focus mode, the rail's pages, the canvas's keys and undo", async () => {
  const did: string[] = [];
  let step = { undo: () => {}, canUndo: false };
  let change = (_: { id: string }[]) => {};
  function App({ dialog }: { dialog: boolean }) {
    kit.useFocusMode({ hidden: { files: false }, onHidden: () => did.push("focus"), remember: "test.focus" });
    kit.useCanvasHotkeys({ onInsert: () => did.push("insert") });
    const [nodes, setNodes] = useState([{ id: "a" }]);
    const [edges, setEdges] = useState([]);
    step = kit.useUndo(nodes, edges, setNodes, setEdges, "one");
    change = setNodes;
    return h(
      "div",
      null,
      h(kit.Rail, {
        pages: [{ id: "notes", label: "Notes", icon: "a-notes" }],
        page: "notes",
        onPage: () => did.push("page"),
        wide: false,
        onWide: () => did.push("wide"),
      }),
      h("output", null, String(nodes.length)),
      dialog ? h(Dialog, { title: "Settings", onClose: () => undefined }) : null,
    );
  }
  const all = async () => {
    for (const key of [
      { key: "F", code: "KeyF", ctrlKey: true, shiftKey: true },
      { key: "1", code: "Digit1", altKey: true },
      { key: "\\", code: "Backslash", ctrlKey: true },
      { key: "/" },
      { key: "z", code: "KeyZ", ctrlKey: true },
    ])
      await act(async () => void press(key, document.body));
  };
  const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 400))));
  await act(async () => root.render(h(App, { dialog: false })));
  await settle();
  // a step to undo: a second node
  await act(async () => change([{ id: "a" }, { id: "b" }]));
  await settle();
  assert.equal(step.canUndo, true);
  await act(async () => root.render(h(App, { dialog: true })));
  await all();
  assert.deepEqual(did, [], "nothing behind the dialog moved");
  assert.equal(document.querySelector("output")?.textContent, "2", "nor undid");
  await act(async () => root.render(h(App, { dialog: false })));
  await all();
  assert.deepEqual(did, ["focus", "page", "wide", "insert"]);
  assert.equal(document.querySelector("output")?.textContent, "1", "Ctrl Z is the canvas's again");
  await act(async () => root.render(null));
});

test("the lightbox is modal as a dialog is: the app's keys wait while a picture is open", async () => {
  await act(async () =>
    root.render(h(kit.Lightbox, { item: { kind: "image", src: "a.png", caption: "" }, onClose: () => undefined })),
  );
  assert.equal(dialogOpen(), true);
  await act(async () => root.render(null));
  assert.equal(dialogOpen(), false);
});

test("Esc is the canvas's only when it has something to do with it: else it goes on to the page", async () => {
  let said: boolean | undefined = true;
  let asked = 0;
  const reached: boolean[] = [];
  const page = (e: Event) => reached.push(e.defaultPrevented);
  function App() {
    kit.useCanvasHotkeys({
      onEscape: () => {
        asked++;
        return said;
      },
    });
    return null;
  }
  await act(async () => root.render(h(App)));
  dom.window.addEventListener("keydown", page);
  for (const answer of [true, false, undefined]) {
    said = answer;
    press({ key: "Escape" }, document.body);
  }
  dom.window.removeEventListener("keydown", page);
  await act(async () => root.render(null));
  assert.equal(asked, 3);
  assert.deepEqual(reached, [true, false, true], "one that says nothing takes it, as before");
});
