// Focus mode (paperboat-ui#67): Ctrl Shift F (⌘ Shift F) collapses every collapsible panel through the app's
// own panel state and the same key opens them again as they were, sizes untouched; View › Focus mode is checked while
// it is on; the key is heard ahead of anything focused (an editor that stops the key or binds it never gets it) and
// Esc never leaves. Driven in jsdom; the drawn layout and the kit's real editor (Standard, Vim, Helix) in Chromium
// (focusModeBrowser.test.ts).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true, url: "http://localhost/" });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  localStorage: dom.window.localStorage,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: (f: () => void) => setTimeout(f, 0),
  cancelAnimationFrame: (n: number) => clearTimeout(n),
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/focus-mode-test.mjs");
await build({
  stdin: {
    contents:
      'export { focusCollapse, focusCommand, focusHeld, focusRestore, isFocusKey, useFocusMode, useShortcuts, MenuBar, Panel, FOCUS_KEYS } from "./src/index.ts";',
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
const {
  focusCollapse,
  focusCommand,
  focusHeld,
  focusRestore,
  isFocusKey,
  useFocusMode,
  useShortcuts,
  MenuBar,
  Panel,
  FOCUS_KEYS,
} = await import(pathToFileURL(out).href);
const { act, createElement: h, useState } = await import("react");
const { createRoot } = await import("react-dom/client");

const K = (key: string, more: Record<string, boolean> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...more,
});

test("the key: Ctrl (or ⌘) Shift F, and nothing like it", () => {
  assert.equal(FOCUS_KEYS, "Ctrl Shift F");
  assert.ok(isFocusKey(K("F", { ctrlKey: true, shiftKey: true })));
  assert.ok(isFocusKey(K("F", { metaKey: true, shiftKey: true })), "Cmd Shift F on a Mac");
  for (const [k, m] of [
    ["f", { ctrlKey: true }],
    ["F", { shiftKey: true }],
    ["F", { ctrlKey: true, shiftKey: true, altKey: true }],
    ["Escape", {}],
    ["Enter", { ctrlKey: true, shiftKey: true }],
    ["e", { ctrlKey: true, shiftKey: true }],
  ] as const)
    assert.ok(!isFocusKey(K(k, m)), `${JSON.stringify(m)} ${k}`);
  assert.ok(!isFocusKey({ ...K("F", { ctrlKey: true, shiftKey: true }), repeat: true }), "held down: once");
  assert.ok(!isFocusKey({ ...K("F", { ctrlKey: true, shiftKey: true }), isComposing: true }), "mid-composition");
});

test("the command: View › Focus mode, checked while on, the key shown but left to the hook", () => {
  let ran = 0;
  const c = focusCommand({ on: true, onToggle: () => ran++ });
  assert.deepEqual(
    [c.id, c.label, c.menu, c.shortcut, c.checked, c.chord],
    ["view.focus", "Focus mode", "view", "Ctrl Shift F", true, undefined],
  );
  assert.equal(focusCommand({ on: false, onToggle: () => {} }).checked, false);
  c.run();
  assert.equal(ran, 1);
});

test("the layout: collapse all, held while one it collapsed stays collapsed, back as it was", () => {
  const before = { l: false, f: false, b: true, r: false };
  assert.deepEqual(focusCollapse(before), { l: true, f: true, b: true, r: true });
  assert.ok(focusHeld(before, focusCollapse(before)));
  assert.ok(focusHeld(before, { l: false, f: true, b: true, r: true }), "one opened by hand: the others still wait");
  assert.ok(!focusHeld(before, { l: false, f: false, b: true, r: false }), "every one opened by hand: over");
  assert.ok(!focusHeld(null, focusCollapse(before)));
  assert.ok(!focusHeld({ b: true }, { b: true }), "it collapsed nothing");
  assert.deepEqual(focusRestore(before, { l: true, f: false, b: false, r: true }), before);
  assert.deepEqual(
    focusRestore({ l: false }, { l: true, x: true }),
    { l: false, x: true },
    "a panel gained since stays as it is",
  );
});

type Hidden = Record<string, boolean>;
let mounts = 0;
async function mount(
  initial: Hidden = { l: false, f: false, b: true, r: false },
  remember = `mount-${++mounts}.focus`,
) {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const editorGot: string[] = [],
    toggled: string[] = [],
    ran: string[] = [];
  const app: { hidden?: Hidden; set?: (h: Hidden) => void; on?: boolean } = {};
  function App() {
    // the app's own panel state (what its hide keys, Ctrl B and Ctrl J set) and its sizes
    const [hidden, setHidden] = useState<Hidden>(initial);
    const [widths] = useState({ l: 231, f: 333, r: 287 });
    const focus = useFocusMode({ hidden, onHidden: setHidden, remember });
    Object.assign(app, { hidden, set: setHidden, on: focus.on });
    const commands = [
      {
        id: "view.files",
        label: "Files",
        menu: "view",
        group: "panels",
        shortcut: "Ctrl B",
        chord: { key: "b", ctrl: true },
        checked: !hidden.l,
        run: () => setHidden((x: Hidden) => ({ ...x, l: !x.l })),
      },
      focusCommand({
        on: focus.on,
        onToggle: () => {
          toggled.push("menu");
          focus.toggle();
        },
      }),
      // keys near it an app may hold: Find (Ctrl F), Run all cells (Ctrl Shift Enter, Malachite's), and one an app might
      // still bind to Ctrl Shift F (Articula's flat model had it): the focus key must run none of them
      {
        id: "edit.find",
        label: "Find",
        menu: "edit",
        group: "find",
        shortcut: "Ctrl F",
        chord: { key: "f", ctrl: true },
        run: () => ran.push("find"),
      },
      {
        id: "note.runall",
        label: "Run all cells",
        menu: "note",
        group: "run",
        shortcut: "Ctrl Shift Enter",
        chord: { key: "enter", ctrl: true, shift: true },
        run: () => ran.push("runall"),
      },
      {
        id: "model.flat",
        label: "Flat model",
        menu: "model",
        group: "model",
        shortcut: "Ctrl Shift F",
        chord: { key: "f", ctrl: true, shift: true },
        run: () => ran.push("flat"),
      },
    ];
    useShortcuts(commands);
    const side = (id: string, name: string, s: "left" | "right") =>
      h(
        Panel,
        {
          name,
          side: s,
          width: widths[id as "l"],
          hidden: hidden[id],
          onHidden: (v: boolean) => setHidden((x: Hidden) => ({ ...x, [id]: v })),
        },
        name,
      );
    return h(
      "div",
      { className: "win frame" },
      h("header", { className: "bar" }, h(MenuBar, { commands, menus: [{ id: "view", label: "View" }] })),
      h("nav", { className: "rail" }, "rail"),
      side("l", "Files", "left"),
      h(
        "div",
        { className: "bay" },
        h(
          "section",
          { className: "panel", "aria-label": "Script", "data-focus": true },
          h("textarea", {
            id: "ed",
            // an editor that takes every key it sees and stops it (CodeMirror's keymaps, Vim's own handler)
            onKeyDown: (e: KeyboardEvent) => {
              editorGot.push(e.key);
              e.stopPropagation();
              e.preventDefault();
            },
          }),
        ),
        side("f", "Figure", "right"),
        h(
          Panel,
          {
            name: "Console",
            side: "bottom",
            hidden: hidden.b,
            onHidden: (v: boolean) => setHidden((x: Hidden) => ({ ...x, b: v })),
          },
          "julia>",
        ),
      ),
      side("r", "Workspace", "right"),
    );
  }
  await act(async () => root.render(h(App)));
  const press = (el: Element, key: string, more: Record<string, boolean> = {}) =>
    act(async () => {
      const ev = new dom.window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more });
      el.dispatchEvent(ev);
      return ev;
    });
  const layout = () =>
    [...host.querySelectorAll<HTMLElement>(".panel")].map(
      (p) => `${p.getAttribute("aria-label")}: ${p.className} ${p.style.width}`,
    );
  const menu = () =>
    act(async () => {
      host.querySelector<HTMLButtonElement>(".menu-title")!.click();
    });
  const item = () =>
    [...document.querySelectorAll('[role="menuitemcheckbox"]')].find((i) =>
      i.textContent!.includes("Focus mode"),
    ) as HTMLElement;
  return { host, root, app, editorGot, toggled, ran, press, layout, menu, item, ed: document.getElementById("ed")! };
}

test("toggling: the key collapses every panel through the app's state and opens them as they were, ahead of a focused editor", async () => {
  const t = await mount();
  const before = t.layout();
  assert.deepEqual(
    before.map((l) => l.replace(/:.*/, "")),
    ["Files", "Script", "Figure", "Console", "Workspace"],
  );
  const ev = await t.press(t.ed, "F", { ctrlKey: true, shiftKey: true });
  assert.ok(ev.defaultPrevented, "not the browser's, not the page's");
  assert.deepEqual(t.editorGot, [], "the editor never saw it");
  assert.deepEqual(t.ran, [], "no command of the app ran: not Find, not Run all cells, not one bound to the same key");
  assert.deepEqual(
    t.app.hidden,
    { l: true, f: true, b: true, r: true },
    "every collapsible panel collapsed, in the app's own state",
  );
  assert.ok(t.app.on);
  assert.ok(t.host.querySelector(".rail") && t.host.querySelector(".bar"), "the rail and the bar stay");
  assert.ok(
    [...t.host.querySelectorAll(".panel.side")].every((p) => p.classList.contains("hidden")),
    "the side panels: their slim bars",
  );
  assert.ok(t.host.querySelector(".panel.bottom")!.classList.contains("hidden"));
  assert.deepEqual(
    t.layout().map((l) => l.replace(/ hidden/, "").replace(/.* /, "")),
    before.map((l) => l.replace(/.* /, "")),
    "the widths kept while collapsed",
  );

  await t.press(t.ed, "Escape");
  assert.ok(t.app.on, "Esc is the editor's");
  assert.deepEqual(t.editorGot, ["Escape"]);
  await t.press(t.ed, "F", { metaKey: true, shiftKey: true, repeat: true });
  assert.ok(t.app.on, "a held key toggles once");

  await t.press(t.ed, "F", { metaKey: true, shiftKey: true });
  assert.ok(!t.app.on);
  assert.deepEqual(
    t.app.hidden,
    { l: false, f: false, b: true, r: false },
    "as they were: the Console stays collapsed",
  );
  assert.deepEqual(t.layout(), before, "which panels show and their widths: as before");
  await act(async () => t.root.unmount());
});

test("the View menu: Focus mode checked while on, and it toggles", async () => {
  const t = await mount();
  await t.menu();
  assert.equal(t.item().getAttribute("aria-checked"), "false");
  assert.match(t.item().textContent!, /Ctrl Shift F/);
  await act(async () => {
    t.item().click();
  });
  assert.ok(t.app.on);
  assert.deepEqual(t.toggled, ["menu"]);
  await t.menu();
  assert.equal(t.item().getAttribute("aria-checked"), "true");
  await act(async () => {
    t.item().click();
  });
  assert.ok(!t.app.on);
  assert.deepEqual(t.app.hidden, { l: false, f: false, b: true, r: false });
  await act(async () => t.root.unmount());
});

test("a panel opened by hand while on: the key still brings back the whole layout; all opened by hand, it is over", async () => {
  const t = await mount();
  await t.press(document.body, "F", { ctrlKey: true, shiftKey: true });
  await t.press(document.body, "b", { ctrlKey: true }); // Ctrl B: Files opens
  assert.deepEqual(t.app.hidden, { l: false, f: true, b: true, r: true });
  assert.ok(t.app.on);
  await t.press(document.body, "F", { ctrlKey: true, shiftKey: true });
  assert.deepEqual(t.app.hidden, { l: false, f: false, b: true, r: false });
  assert.ok(!t.app.on);

  await t.press(document.body, "F", { ctrlKey: true, shiftKey: true });
  await act(async () => t.app.set!({ l: false, f: false, b: false, r: false })); // each one opened again (and the Console too)
  assert.ok(!t.app.on, "over: nothing it collapsed is collapsed");
  await t.press(document.body, "F", { ctrlKey: true, shiftKey: true });
  assert.deepEqual(t.app.hidden, { l: true, f: true, b: true, r: true }, "the key starts it afresh");
  await act(async () => t.root.unmount());
});

test("nothing open: the key does nothing; unmounted, it isn't heard", async () => {
  const t = await mount({ l: true, f: true, b: true, r: true });
  await t.press(document.body, "F", { ctrlKey: true, shiftKey: true });
  assert.ok(!t.app.on);
  assert.deepEqual(t.app.hidden, { l: true, f: true, b: true, r: true });
  await act(async () => t.root.unmount());
  const ev = await t.press(document.body, "F", { ctrlKey: true, shiftKey: true });
  assert.ok(!ev.defaultPrevented);
});

test("remember: a reload in focus mode can still leave it", async () => {
  localStorage.clear();
  const t = await mount(undefined, "test.focus");
  await t.press(document.body, "F", { ctrlKey: true, shiftKey: true });
  assert.deepEqual(JSON.parse(localStorage.getItem("test.focus")!), { l: false, f: false, b: true, r: false });
  await act(async () => t.root.unmount());
  // the app reloads its own (collapsed) panels and focus mode its layout to come back to
  const again = await mount({ l: true, f: true, b: true, r: true }, "test.focus");
  assert.ok(again.app.on);
  await again.press(document.body, "F", { ctrlKey: true, shiftKey: true });
  assert.deepEqual(again.app.hidden, { l: false, f: false, b: true, r: false });
  assert.equal(localStorage.getItem("test.focus"), null, "left: forgotten");
  await act(async () => again.root.unmount());
});

test("every app remembers it: a morph away and Back (a page loaded again) finds focus mode on (QA of Morph mode, B5)", () => {
  // Malachite gave no key and lost focus mode across a morph; the kit's type has no way to leave it out now
  const src = fs.readFileSync(new URL("../src/layout/focusMode.ts", import.meta.url), "utf8");
  assert.match(src, /\n {2}remember: string;\n/);
  assert.doesNotMatch(src, /remember\?: string/);
});

test("Ctrl Shift Enter is the app's again (Malachite's Run all cells), and Ctrl F its Find; neither touches focus mode", async () => {
  const t = await mount();
  await t.press(document.body, "Enter", { ctrlKey: true, shiftKey: true });
  await t.press(document.body, "f", { ctrlKey: true });
  assert.deepEqual(t.ran, ["runall", "find"]);
  assert.ok(!t.app.on);
  await t.press(document.body, "F", { ctrlKey: true, shiftKey: true });
  assert.ok(t.app.on);
  assert.deepEqual(t.ran, ["runall", "find"]);
  await act(async () => t.root.unmount());
});
