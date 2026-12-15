// Preview tabs (the hub's "Preview tabs" note): a file you only look at opens in one short-lived tab, its name in
// italic, and the next one opened the same way takes its place; an edit, a double click, Pin, a run or Keep open
// keeps it. The rules are pure (tabs.ts); the strip and the tree are driven in jsdom.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { keepCommand, keepTab, openTab, tabMenu } from "../../src/editor/tabs.ts";
import { DEFAULT_EDITOR_SETTINGS } from "../../src/editor/settings.ts";
import { configTemplate, editorOf, readConfig } from "../../src/editor/useEditorSettings.ts";

const strip = (tabs: string[], current: string | null, preview: string | null = null) => ({ tabs, current, preview });

test("a preview opens right of the shown tab, after the pins, and the next one takes its place", () => {
  const pinned = new Set(["main.jl"]);
  let s = openTab(strip(["main.jl", "plots.jl", "fit.jl"], "plots.jl"), "data.jl", { pinned });
  assert.deepEqual(s, {
    tabs: ["main.jl", "plots.jl", "data.jl", "fit.jl"],
    current: "data.jl",
    preview: "data.jl",
    closed: [],
  });
  s = openTab(s, "solve.jl", { pinned });
  assert.deepEqual(
    s,
    {
      tabs: ["main.jl", "plots.jl", "solve.jl", "fit.jl"],
      current: "solve.jl",
      preview: "solve.jl",
      closed: ["data.jl"],
    },
    "same place, no new tab",
  );
  // the shown tab a pin: the new one still goes after the pins
  assert.deepEqual(
    openTab(strip(["main.jl", "a.jl"], "main.jl"), "b.jl", { pinned: new Set(["main.jl", "a.jl"]) }).tabs,
    ["main.jl", "a.jl", "b.jl"],
  );
  assert.deepEqual(openTab(strip([], null), "a.jl", {}), {
    tabs: ["a.jl"],
    current: "a.jl",
    preview: "a.jl",
    closed: [],
  });
});

test("an unsaved or pinned preview is never replaced: it stays, kept, and the new preview opens beside it", () => {
  const s = strip(["a.jl", "b.jl"], "b.jl", "b.jl");
  assert.deepEqual(openTab(s, "c.jl", { dirty: (p) => p === "b.jl" }), {
    tabs: ["a.jl", "b.jl", "c.jl"],
    current: "c.jl",
    preview: "c.jl",
    closed: [],
  });
  assert.deepEqual(openTab(s, "c.jl", { pinned: new Set(["b.jl"]) }), {
    tabs: ["a.jl", "b.jl", "c.jl"],
    current: "c.jl",
    preview: "c.jl",
    closed: [],
  });
});

test("a file already open just shows: a kept tab stays kept, a preview stays a preview", () => {
  const s = strip(["main.jl", "plots.jl", "solve.jl"], "solve.jl", "solve.jl");
  assert.deepEqual(openTab(s, "plots.jl", {}), {
    tabs: ["main.jl", "plots.jl", "solve.jl"],
    current: "plots.jl",
    preview: "solve.jl",
    closed: [],
  });
  assert.deepEqual(openTab(s, "solve.jl", {}).preview, "solve.jl");
  // a deliberate open of the preview (a double click in Files) keeps it, in place
  assert.deepEqual(openTab(s, "solve.jl", { keep: true }), {
    tabs: ["main.jl", "plots.jl", "solve.jl"],
    current: "solve.jl",
    preview: null,
    closed: [],
  });
});

test("a kept open goes right of the shown tab and leaves the preview as it is", () => {
  const s = strip(["main.jl", "plots.jl", "solve.jl"], "plots.jl", "solve.jl");
  assert.deepEqual(openTab(s, "new.jl", { keep: true }), {
    tabs: ["main.jl", "plots.jl", "new.jl", "solve.jl"],
    current: "new.jl",
    preview: "solve.jl",
    closed: [],
  });
});

test("keepTab keeps the preview in place; any other tab is left alone", () => {
  const s = strip(["a.jl", "b.jl"], "b.jl", "b.jl");
  assert.deepEqual(keepTab(s, "b.jl"), { tabs: ["a.jl", "b.jl"], current: "b.jl", preview: null });
  assert.equal(keepTab(s, "a.jl"), s);
});

test("the cap counts kept tabs only and never drops a pinned, unsaved or shown tab", () => {
  const tabs = ["p.jl", "a.jl", "b.jl", "c.jl"];
  const s = strip(tabs, "c.jl", "c.jl");
  // three kept and a preview: a fourth kept one is past a cap of 3, the preview doesn't count
  const opts = { keep: true, limit: 3, pinned: new Set(["p.jl"]), dirty: (p: string) => p === "a.jl" };
  assert.deepEqual(openTab(s, "d.jl", opts), {
    tabs: ["p.jl", "a.jl", "c.jl", "d.jl"],
    current: "d.jl",
    preview: "c.jl",
    closed: ["b.jl"],
  });
  assert.deepEqual(
    openTab(s, "e.jl", { limit: 3 }).closed,
    ["c.jl"],
    "a new preview passes the cap: it only replaces the old one",
  );
  assert.deepEqual(
    openTab(strip(["p.jl", "a.jl"], "a.jl"), "d.jl", { ...opts, limit: 1 }).closed,
    [],
    "nothing it may drop: the strip grows",
  );
});

test("the tab menu: Keep open first for the preview, and Pin keeps it too", () => {
  const said: string[] = [];
  const set = { tabs: ["a.jl", "b.jl"], pinned: new Set<string>(), preview: "b.jl" };
  const actions = {
    close: () => {},
    keep: (p: string) => said.push(`keep ${p}`),
    pin: (p: string, on: boolean) => said.push(`pin ${p} ${on}`),
  };
  const items = tabMenu("b.jl", set, actions);
  const first = items[0] as { id: string; label: string; shortcut?: string; run: () => void };
  assert.deepEqual([first.id, first.label, first.shortcut, items[1]], ["tab-keep", "Keep open", "Enter", "-"]);
  (items.find((i) => typeof i === "object" && "id" in i && i.id === "tab-pin") as { run: () => void }).run();
  assert.deepEqual(said, ["keep b.jl", "pin b.jl true"], "a pinned tab is never a preview");
  assert.ok(
    !tabMenu("a.jl", set, actions).some((i) => typeof i === "object" && "id" in i && i.id === "tab-keep"),
    "a kept tab has no Keep open",
  );
  assert.ok(
    !tabMenu("b.jl", set, { close: () => {} }).some((i) => typeof i === "object" && "id" in i && i.id === "tab-keep"),
    "nor a host without keep",
  );
});

test("Keep open is a command (tab.keep) with no key, for Ctrl K", () => {
  let kept = "";
  const on = keepCommand({ current: "b.jl", preview: "b.jl" }, (p) => (kept = p));
  assert.equal(on.id, "tab.keep");
  assert.equal(on.label, "Keep open");
  assert.equal(on.chord, undefined);
  assert.equal(on.enabled, true);
  on.run();
  assert.equal(kept, "b.jl");
  const off = keepCommand({ current: "a.jl", preview: "b.jl" }, () => {});
  assert.equal(off.enabled, false);
  assert.match(off.why ?? "", /preview/);
});

test("the Preview tabs setting: on by default, kept as preview_tabs in the file and editor.previewTabs in settings.json", () => {
  assert.equal(DEFAULT_EDITOR_SETTINGS.previewTabs, true);
  assert.equal(readConfig("[editor]\npreview_tabs = false\n").editor.previewTabs, false);
  assert.equal(readConfig("[editor]\n").editor.previewTabs, true);
  assert.match(configTemplate(DEFAULT_EDITOR_SETTINGS), /^preview_tabs = true/m);
  assert.equal(editorOf({ "editor.previewTabs": false }).previewTabs, false);
  const pane = fs.readFileSync(new URL("../../src/editor/EditorSettingsPane.tsx", import.meta.url), "utf8");
  assert.match(pane, /<Switch label="Preview tabs" checked=\{settings\.previewTabs\}/);
});

test("the kit ships IBM Plex Mono Italic 400, IBM's own file, and the preview's name is set in it", () => {
  const css = fs.readFileSync("src/tokens.css", "utf8");
  assert.match(
    css,
    /@font-face \{\s*font-family: "IBM Plex Mono";\s*src: url\("\.\/fonts\/ibm-plex-mono-400-italic\.woff2"\) format\("woff2"\);\s*font-weight: 400;\s*font-style: italic;/,
  );
  assert.equal(fs.readFileSync("src/fonts/ibm-plex-mono-400-italic.woff2").toString("latin1", 0, 4), "wOF2");
  const ui = fs.readFileSync("src/ui.css", "utf8");
  assert.match(ui, /\.editor-tab\.preview \.editor-tab-name \{ font-style: italic; \}/);
});

// ── the strip and the tree, in jsdom ──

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
Object.assign(globalThis, {
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
});
const out = path.join(import.meta.dirname, "../../node_modules/.cache/preview-tabs-test.mjs");
await build({
  stdin: {
    contents:
      'export { EditorTabs } from "./src/editor/EditorTabs.tsx"; export { FileTree } from "./src/files/FileTree.tsx";',
    resolveDir: path.join(import.meta.dirname, "../.."),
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
const { EditorTabs, FileTree } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

test("EditorTabs: the preview's name in italic, ', preview' for a screen reader, the tooltip; a double click or Enter on it keeps it", async () => {
  const said: string[] = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const tabs = [{ id: "src/main.jl" }, { id: "src/model.jl", preview: true }];
  const render = (current: string) =>
    act(async () =>
      root.render(
        h(EditorTabs, {
          tabs,
          current,
          onShow: (id: string) => said.push(`show ${id}`),
          onClose: () => {},
          onKeep: (id: string) => said.push(`keep ${id}`),
        }),
      ),
    );
  await render("src/main.jl");
  const [main, model] = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
  assert.ok(model.classList.contains("preview"));
  assert.ok(!main.classList.contains("preview"));
  assert.equal(model.getAttribute("aria-label"), "model.jl, preview");
  assert.equal(main.getAttribute("aria-label"), null);
  assert.match(
    model.title,
    /^src\/model\.jl\nPreview: the next file you open takes its place\. Double-click to keep it\.$/,
  );
  const key = (el: HTMLElement, k: string) =>
    act(async () => {
      el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    });
  await key(model, "Enter");
  assert.deepEqual(said, ["show src/model.jl"], "Enter on a preview that isn't shown shows it");
  await render("src/model.jl");
  said.length = 0;
  await key(model, "Enter");
  await key(model, " ");
  assert.deepEqual(
    said,
    ["keep src/model.jl", "show src/model.jl"],
    "Enter on the shown preview keeps it; Space shows, as today",
  );
  said.length = 0;
  await act(async () => {
    model.dispatchEvent(new dom.window.MouseEvent("dblclick", { bubbles: true }));
  });
  await act(async () => {
    main.dispatchEvent(new dom.window.MouseEvent("dblclick", { bubbles: true }));
  });
  assert.deepEqual(said, ["keep src/model.jl"], "a double click keeps a preview; on a kept tab it does nothing more");
  await act(async () => root.unmount());
});

test("TabMenu (#211): the head names the tab as the tab shows it, with its own icon, on one line", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const lock = h("span", { "data-lock": "" }, "L");
  const tabs = [{ id: "lib:Modelica.Blocks.Math.Add", label: "Add", icon: lock, preview: true }, { id: "src/main.jl" }];
  await act(async () =>
    root.render(h(EditorTabs, { tabs, current: "src/main.jl", onShow() {}, onClose() {}, menu: () => [] })),
  );
  const open = async (tab: HTMLElement) => {
    await act(async () => {
      tab.dispatchEvent(
        new dom.window.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 10, clientY: 10 }),
      );
    });
    return host.querySelector<HTMLElement>(".file-menu-head")!;
  };
  const [lib, main] = [...host.querySelectorAll<HTMLElement>('[role="tab"]')];
  const head = await open(lib);
  assert.equal(
    head.textContent,
    "LAdd · preview",
    "its label and its lock, not `lib:Modelica.Blocks.Math.Add` and the file icon",
  );
  assert.ok(head.querySelector("[data-lock]"));
  assert.equal(head.querySelector("svg"), null, "no file-type icon beside the lock");
  assert.equal(host.querySelector(".menu")?.getAttribute("aria-label"), "Add: tab actions");
  await act(async () =>
    document.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
  );
  // a tab without a label or icon: as before, the file's name and its type's icon
  const plain = await open(main);
  assert.equal(plain.textContent, "main.jl");
  assert.ok(plain.querySelector("svg"));
  await act(async () => root.unmount());
});

test("FileTree: a click or Enter opens as a preview, a double click keeps", async () => {
  const said: string[] = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const entries = [{ path: "fit.jl", name: "fit.jl", depth: 0, kind: "file" }];
  await act(async () =>
    root.render(
      h(FileTree, {
        entries,
        actions: { onOpen: (e: { path: string }, how?: { keep: boolean }) => said.push(`${e.path} ${how?.keep}`) },
      }),
    ),
  );
  const row = host.querySelector<HTMLElement>(".file-row")!;
  await act(async () => {
    row.click();
  });
  await act(async () => {
    row.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  });
  await act(async () => {
    row.dispatchEvent(new dom.window.MouseEvent("dblclick", { bubbles: true }));
  });
  assert.deepEqual(said, ["fit.jl false", "fit.jl false", "fit.jl true"]);
  await act(async () => root.unmount());
});
