// Choosing several rows in the file tree (the P7 "Make a package from these…"): Shift click takes the run from the
// last row pressed, Ctrl or Cmd click adds or takes away one row, and the keys do the same (Shift ↑ ↓, Ctrl Space,
// Ctrl A, Escape). The chosen rows are the kit's selected rows (`.on`, aria-selected); a plain click chooses nothing
// more than before (the open file stays the one marked). Driven in jsdom; `choose` is pure.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import type { FileEntry } from "../src/files/FileTree.tsx";
import { choose } from "../src/files/tree.ts";

const E = (path: string, depth: number, kind: "file" | "folder" = "file"): FileEntry => ({
  path,
  name: path.split("/").pop()!,
  depth,
  kind,
});
const rows = [
  E("src", 0, "folder"),
  E("src/a.jl", 1),
  E("src/b.jl", 1),
  E("data", 0, "folder"),
  E("data/x.csv", 1),
  E("README.md", 0),
];

test("choose: one press chooses nothing more, Ctrl adds and takes away, Shift takes the run from the anchor", () => {
  assert.deepEqual(choose(rows, [], undefined, "src/a.jl", "one"), { chosen: [], anchor: "src/a.jl" });
  // Ctrl after a plain press: the pressed row and this one
  assert.deepEqual(choose(rows, [], "src/a.jl", "data/x.csv", "toggle"), {
    chosen: ["src/a.jl", "data/x.csv"],
    anchor: "data/x.csv",
  });
  assert.deepEqual(choose(rows, ["src/a.jl", "data/x.csv"], "data/x.csv", "src/a.jl", "toggle"), {
    chosen: ["data/x.csv"],
    anchor: "src/a.jl",
  });
  // Shift: from the anchor to the row, either way, in the tree's order; the anchor stays
  assert.deepEqual(choose(rows, [], "src/b.jl", "data/x.csv", "range"), {
    chosen: ["src/b.jl", "data", "data/x.csv"],
    anchor: "src/b.jl",
  });
  assert.deepEqual(choose(rows, ["README.md"], "data/x.csv", "src/a.jl", "range"), {
    chosen: ["src/a.jl", "src/b.jl", "data", "data/x.csv"],
    anchor: "data/x.csv",
  });
  assert.deepEqual(
    choose(rows, [], undefined, "data", "range"),
    { chosen: ["data"], anchor: "data" },
    "no anchor yet: just the row",
  );
  // an anchor no longer shown (its folder shut) counts as none
  assert.deepEqual(choose(rows, [], "gone.jl", "data", "range"), { chosen: ["data"], anchor: "data" });
});

const dom = new JSDOM("<!doctype html><div id=r></div>", { pretendToBeVisual: true });
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
});
for (const k of ["innerWidth", "innerHeight"] as const)
  Object.defineProperty(globalThis, k, { get: () => dom.window[k], configurable: true });
// the menu under ⋯ listens on the window (useDismiss)
for (const k of ["addEventListener", "removeEventListener"] as const)
  Object.assign(globalThis, { [k]: dom.window[k].bind(dom.window) });
const out = path.join(import.meta.dirname, "../node_modules/.cache/file-tree-multi-test.mjs");
await build({
  stdin: {
    contents:
      'export { FileTree } from "./src/files/index.ts"; export { HubFiles } from "./src/workspace/HubFiles.tsx";',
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
const { FileTree, HubFiles } = await import(pathToFileURL(out).href);
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");

async function mount(extra: Record<string, unknown> = {}) {
  const opened: string[] = [],
    told: string[][] = [];
  const host = document.getElementById("r")!,
    root = createRoot(host);
  await act(async () =>
    root.render(
      h(FileTree, {
        entries: rows,
        active: "README.md",
        ariaLabel: "Files",
        closed: false, // every folder open, as these rows were written for
        actions: { onOpen: (e: FileEntry) => opened.push(e.path) },
        onSelect: (chosen: FileEntry[]) => told.push(chosen.map((e) => e.path)),
        ...extra,
      }),
    ),
  );
  const row = (p: string) => host.querySelector<HTMLElement>(`[role=treeitem][data-path="${p}"]`)!;
  const click = (p: string, init: MouseEventInit = {}) =>
    act(async () => {
      row(p).dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
    });
  const key = (p: string, init: KeyboardEventInit) =>
    act(async () => {
      row(p).dispatchEvent(new dom.window.KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
    });
  const on = () =>
    [...host.querySelectorAll<HTMLElement>("[role=treeitem]")]
      .filter((r) => r.classList.contains("on"))
      .map((r) => r.dataset.path);
  const selected = () =>
    [...host.querySelectorAll<HTMLElement>("[role=treeitem][aria-selected=true]")].map((r) => r.dataset.path);
  return { host, root, opened, told, row, click, key, on, selected };
}

test("a plain click opens the file and marks nothing new; Ctrl and Cmd click choose rows without opening them", async () => {
  const t = await mount();
  assert.equal(t.host.querySelector("[role=tree]")!.getAttribute("aria-multiselectable"), "true");
  await t.click("src/a.jl");
  assert.deepEqual(t.opened, ["src/a.jl"]);
  assert.deepEqual(t.on(), ["README.md"], "the host's open file is still the one marked");
  await t.click("data/x.csv", { ctrlKey: true });
  assert.deepEqual(t.opened, ["src/a.jl"], "Ctrl click doesn't open");
  assert.deepEqual(t.on(), ["src/a.jl", "data/x.csv", "README.md"]);
  assert.deepEqual(t.selected(), ["src/a.jl", "data/x.csv", "README.md"]);
  await t.click("src", { metaKey: true });
  assert.deepEqual(t.on(), ["src", "src/a.jl", "data/x.csv", "README.md"]);
  assert.ok(t.row("src/a.jl"), "Cmd click on a folder doesn't shut it");
  await t.click("src/a.jl", { ctrlKey: true });
  assert.deepEqual(t.told.at(-1), ["src", "data/x.csv"]);
  await act(async () => t.root.unmount());
});

test("Shift click takes the run from the last row pressed; a plain click lets it go", async () => {
  const t = await mount();
  await t.click("src/b.jl");
  await t.click("data/x.csv", { shiftKey: true });
  assert.deepEqual(t.told.at(-1), ["src/b.jl", "data", "data/x.csv"]);
  assert.deepEqual(t.opened, ["src/b.jl"], "Shift click doesn't open");
  await t.click("src/a.jl", { shiftKey: true });
  assert.deepEqual(t.told.at(-1), ["src/a.jl", "src/b.jl"], "the anchor stays where it was");
  await t.click("README.md");
  assert.deepEqual(t.told.at(-1), []);
  assert.deepEqual(t.on(), ["README.md"]);
  await act(async () => t.root.unmount());
});

test("the keys: ↑ ↓ move, Shift ↑ ↓ take the run, Ctrl Space toggles, Ctrl A takes every row shown, Escape lets go", async () => {
  const t = await mount();
  t.row("src/a.jl").focus();
  await t.key("src/a.jl", { key: "ArrowDown" });
  assert.equal(document.activeElement, t.row("src/b.jl"));
  assert.deepEqual(t.told, [], "a plain arrow only moves");
  await t.key("src/b.jl", { key: "ArrowDown", shiftKey: true });
  assert.equal(document.activeElement, t.row("data"));
  assert.deepEqual(t.told.at(-1), ["src/b.jl", "data"]);
  await t.key("data", { key: "ArrowDown", shiftKey: true });
  assert.deepEqual(t.told.at(-1), ["src/b.jl", "data", "data/x.csv"]);
  await t.key("data/x.csv", { key: "ArrowUp" });
  assert.equal(document.activeElement, t.row("data"));
  await t.key("data", { key: " ", ctrlKey: true });
  assert.deepEqual(t.told.at(-1), ["src/b.jl", "data/x.csv"]);
  await t.key("data", { key: "a", ctrlKey: true });
  assert.deepEqual(
    t.told.at(-1),
    rows.map((r) => r.path),
  );
  let heard = 0;
  const outside = () => {
    heard++;
  };
  window.addEventListener("keydown", outside);
  await t.key("data", { key: "Escape" });
  assert.deepEqual(t.told.at(-1), []);
  assert.equal(heard, 0, "Escape letting go of rows goes no further");
  // after letting go, a Ctrl click starts afresh: never with the run's old anchor
  await t.click("README.md", { ctrlKey: true });
  assert.deepEqual(t.told.at(-1), ["README.md"]);
  await t.key("data", { key: "Escape" });
  assert.equal(heard, 0);
  await t.key("data", { key: "Escape" });
  assert.equal(heard, 1, "with nothing chosen, Escape is the page's");
  window.removeEventListener("keydown", outside);
  await act(async () => t.root.unmount());
});

test("the app's menu hears the chosen rows; a right click outside them chooses that row alone", async () => {
  const heard: string[][] = [];
  const t = await mount({
    menu: (_e: FileEntry | undefined, chosen: FileEntry[] = []) => {
      heard.push(chosen.map((e) => e.path));
      return [{ label: "Make a package from these…", run: () => {} }];
    },
  });
  await t.click("src/a.jl");
  await t.click("src/b.jl", { ctrlKey: true });
  await act(async () => {
    t.row("src/b.jl").dispatchEvent(new dom.window.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  });
  assert.deepEqual(heard.at(-1), ["src/a.jl", "src/b.jl"]);
  await act(async () => {
    t.row("data").dispatchEvent(new dom.window.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
  });
  assert.deepEqual(heard.at(-1), ["data"]);
  assert.deepEqual(t.told.at(-1), []);
  await act(async () => t.root.unmount());
});

test("a tree not given onSelect chooses one row as before: Ctrl click opens, Shift ↓ only moves", async () => {
  const t = await mount({ onSelect: undefined });
  assert.equal(t.host.querySelector("[role=tree]")!.getAttribute("aria-multiselectable"), null);
  await t.click("src/a.jl", { ctrlKey: true });
  assert.deepEqual(t.opened, ["src/a.jl"]);
  t.row("src/a.jl").focus();
  await t.key("src/a.jl", { key: "ArrowDown", shiftKey: true });
  assert.equal(document.activeElement, t.row("src/b.jl"));
  assert.deepEqual(t.on(), ["README.md"]);
  await act(async () => t.root.unmount());
});

test("HubFiles: ↓ moves one row (the tree's arrows, not the card's too), and the app's menu and onSelect reach its tree", async () => {
  const host = document.getElementById("r")!,
    root = createRoot(host);
  const told: string[][] = [];
  await act(async () =>
    root.render(
      h(HubFiles, {
        open: true,
        onClose: () => {},
        name: "lab",
        load: async () => rows,
        onOpen: () => {},
        onSelect: (c: FileEntry[]) => told.push(c.map((e) => e.path)),
        menu: () => [],
      }),
    ),
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });
  const row = (p: string) => host.querySelector<HTMLElement>(`[role=treeitem][data-path="${p}"]`)!;
  assert.equal(host.querySelector("[role=tree]")!.getAttribute("aria-multiselectable"), "true");
  row("src").focus();
  await act(async () => {
    row("src").dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
  });
  // folders start closed in the card: src's next row is data
  assert.equal(document.activeElement, row("data"));
  await act(async () => {
    row("README.md").dispatchEvent(
      new dom.window.MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }),
    );
  });
  assert.deepEqual(told.at(-1), ["README.md"]);
  // the card's head: Collapse all closes the folders opened in it
  row("src").focus();
  await act(async () => {
    row("src").dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
    );
  });
  assert.equal(row("src").getAttribute("aria-expanded"), "true");
  // Collapse all is in the head's ⋯ (paperboat-ui#381)
  await act(async () => host.querySelector<HTMLElement>(".hub-fly-head .files-more-key")!.click());
  await act(async () =>
    [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')]
      .find((i) => /Collapse all/.test(i.textContent ?? ""))!
      .click(),
  );
  assert.equal(row("src").getAttribute("aria-expanded"), "false");
  await act(async () => root.unmount());
});

test("Ctrl A in a tree that takes one row at a time does nothing, and never marks the window's text", async () => {
  const t = await mount({ onSelect: undefined });
  const press = new dom.window.KeyboardEvent("keydown", { key: "a", ctrlKey: true, bubbles: true, cancelable: true });
  await act(async () => {
    t.row("src/a.jl").dispatchEvent(press);
  });
  assert.equal(press.defaultPrevented, true);
  assert.deepEqual(t.selected(), ["README.md"], "nothing more is chosen");
  await act(async () => t.root.unmount());
});
